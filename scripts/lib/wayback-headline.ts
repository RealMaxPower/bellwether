/**
 * The headline importer: one PMI value per month, scraped from ISM's monthly
 * Report on Business pages in the Wayback Machine. Each row gets a stable
 * web.archive.org URL as its sourceUrl, so the citation chain stays linkable
 * even though the live ISM site is reCAPTCHA-gated.
 *
 * Three URL eras, all handled here ({slug} is "pmi" or "services"):
 *   2014-09 → ~early 2018: the legacy ism.ws page (single rotating page; the
 *     capture's timestamp determines which month it shows)
 *   2018-mid → 2025-07:    https://www.ismworld.org/...
 *                          /ism-report-on-business/{slug}/{month_lowercase}/
 *   2025-08 → present:     same, but ISM renamed the path segment to
 *                          /ism-pmi-reports/{slug}/{month_lowercase}/
 *
 * Two phases, to be friendly to Wayback's rate limits:
 *   Phase 1 — index: 25 CDX queries (one per monthly URL per path era, plus
 *     the legacy page), broad date ranges, cached for 24 hours.
 *   Phase 2 — extract: for each missing month, walk its captures in
 *     chronological order until the page confirms the expected month and year
 *     and the pattern extracts the value. Takes the *earliest* match — the
 *     as-first-published value rather than ISM's silent later revisions.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  cdxWindowEnd,
  defaultEndMonth,
  isCacheUsable,
  resolveMonth,
  type CdxRow,
  type MonthQueryResult,
} from "./cdx-index";
import {
  annotate,
  captureUrl,
  cdxQuery,
  isCaptchaStub,
  readRows,
  reportRun,
  type Miss,
  type RunContext,
  type WaybackClient,
} from "./wayback";
import type { SectorConfig } from "./wayback-sectors";

const DEFAULT_START = "2014-09";

const CDX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Bump when the set of URLs queryMonthCaptures asks for changes, or the date
// window it asks over, so a cache written by an older build is discarded even
// while still inside its TTL.
const CDX_CACHE_VERSION = 3;

/**
 * ISM renamed the path segment from `ism-report-on-business` to
 * `ism-pmi-reports` around mid-2025. The old URLs now 301 to the new ones, so
 * Wayback still records hits against them but only as redirects — which
 * cdxQuery's `filter=statuscode:200` correctly discards. Querying the old path
 * alone therefore went silently empty from 2025-08 onward. Query both: the old
 * path holds the pre-rename history, the new one everything since.
 */
const MODERN_PATH_SEGMENTS = ["ism-report-on-business", "ism-pmi-reports"] as const;

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

export type HeadlineRow = { date: string; value: number; sourceUrl: string };

interface YearMonth {
  year: number;
  /** 1–12 */
  month: number;
}

const isoMonth = ({ year, month }: YearMonth) => `${year}-${String(month).padStart(2, "0")}-01`;

function parseYM(s: string): YearMonth {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s);
  if (!m) throw new Error(`expected YYYY-MM, got ${s}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

/** Every month from start to end, inclusive. */
export function monthRange(startYM: string, endYM: string): YearMonth[] {
  const end = parseYM(endYM);
  const out: YearMonth[] = [];
  let { year, month } = parseYM(startYM);
  while (year < end.year || (year === end.year && month <= end.month)) {
    out.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

/**
 * The captures that can show the report for {year, month}: from the 1st of the
 * following month, when ISM publishes it, until next year's edition overwrites
 * the page.
 */
export function filterToReleaseWindow(
  captures: readonly CdxRow[],
  { year, month }: YearMonth,
): CdxRow[] {
  const mm = (m: number) => String(m).padStart(2, "0");
  const start = month === 12 ? `${year + 1}0101` : `${year}${mm(month + 1)}01`;
  const end = `${year + 1}${mm(month)}15`;
  return captures.filter((c) => {
    const day = c.timestamp.slice(0, 8);
    return day >= start && day <= end;
  });
}

interface CdxCache {
  version?: number;
  builtAt: number;
  modernByMonth: Record<string, CdxRow[]>;
  legacy: CdxRow[];
}

interface SnapshotIndex {
  modernByMonth: Map<string, CdxRow[]>;
  legacy: CdxRow[];
}

/**
 * null  — every path era failed, we learned nothing.
 * complete:false — at least one era answered but another failed, so the rows
 *   are a floor rather than the full set and must not replace a richer index.
 */
async function queryMonthCaptures(
  client: WaybackClient,
  slug: string,
  monthName: string,
  windowEnd: string,
): Promise<MonthQueryResult> {
  const rows: CdxRow[] = [];
  let answered = 0;
  for (const segment of MODERN_PATH_SEGMENTS) {
    const path = `${segment}/${slug}/${monthName}/`;
    const got = await cdxQuery(
      client,
      `https://www.ismworld.org/supply-management-news-and-reports/reports/${path}`,
      "20180101",
      windowEnd,
    );
    if (got === null) {
      console.warn(`    ! CDX query failed: ${path}`);
      continue;
    }
    answered += 1;
    rows.push(...got);
  }
  if (answered === 0) return null;
  return {
    rows: rows.sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    complete: answered === MODERN_PATH_SEGMENTS.length,
  };
}

async function loadSnapshotIndex(
  sector: SectorConfig,
  { client, dataDir, now }: RunContext,
): Promise<SnapshotIndex> {
  const { headline } = sector;
  const cachePath = join(dataDir, headline.cdxCacheFile);
  const windowEnd = cdxWindowEnd(now());

  // Whatever is on disk, even if stale or the wrong version. A rebuild falls
  // back to it for any query that fails, so a bad day at archive.org degrades
  // to "kept the previous index" rather than "wrote an empty one".
  let previous: CdxCache | null = null;
  if (existsSync(cachePath)) {
    try {
      previous = JSON.parse(readFileSync(cachePath, "utf8")) as CdxCache;
    } catch {
      // Corrupt: rebuild.
    }
  }

  const modernByMonth = new Map<string, CdxRow[]>(
    MONTH_NAMES.map((name) => [name, previous?.modernByMonth?.[name] ?? []]),
  );
  let legacy = previous?.legacy ?? [];

  const ageMs = previous ? now().getTime() - previous.builtAt : Infinity;
  const usable = isCacheUsable({
    version: previous?.version,
    expectedVersion: CDX_CACHE_VERSION,
    ageMs,
    ttlMs: CDX_CACHE_TTL_MS,
    legacyCount: legacy.length,
  });

  // A month with no captures at all means an earlier query failed, so a cache
  // that is otherwise usable still gets just those months refreshed.
  const toQuery = usable
    ? MONTH_NAMES.filter((name) => modernByMonth.get(name)!.length === 0)
    : MONTH_NAMES;

  if (usable && toQuery.length === 0) {
    console.log(`Phase 1 — using cached CDX index (age ${Math.round(ageMs / 60000)}m)`);
    return { modernByMonth, legacy };
  }
  console.log(
    usable
      ? `Phase 1 — cache exists but ${toQuery.length} URL(s) empty (${toQuery.join(", ")}); refreshing those`
      : `Phase 1 — building snapshot index from Wayback CDX ` +
          `(${MONTH_NAMES.length * MODERN_PATH_SEGMENTS.length + 1} queries)`,
  );

  for (const name of toQuery) {
    if (client.stopped("cdx")) break;
    const got = await queryMonthCaptures(client, headline.urlSlug, name, windowEnd);
    const { rows, note } = resolveMonth(got, modernByMonth.get(name)!);
    modernByMonth.set(name, rows);
    console.log(`  /${headline.urlSlug}/${name}/ → ${rows.length} snapshot(s)${note}`);
  }
  if (!usable && !client.stopped("cdx")) {
    const got = await cdxQuery(client, headline.legacyUrl, "20140801", "20181231");
    legacy = got ?? legacy;
    console.log(
      `  legacy ${headline.legacyUrl.split("/").at(-1)} → ${legacy.length} snapshot(s)` +
        (got === null ? " (query failed — kept previous)" : ""),
    );
  }

  const stop = client.stopped("cdx");
  if (stop) {
    // Leave the file alone. Writing it would stamp an index we could not
    // refresh as brand new, and the next 24 hours of runs would trust it.
    const message = `index not refreshed because ${stop}; left ${headline.cdxCacheFile} as it was`;
    console.error(`  ! ${message}`);
    annotate(`${sector.label} headline: ${message}.`);
  } else {
    const cache: CdxCache = {
      version: CDX_CACHE_VERSION,
      builtAt: now().getTime(),
      modernByMonth: Object.fromEntries(modernByMonth),
      legacy,
    };
    writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  }
  return { modernByMonth, legacy };
}

type PageReading =
  | { kind: "value"; value: number }
  | { kind: "captcha" }
  /** The page is a report, but for another month. */
  | { kind: "other-month" }
  /** The right report, and no value in it that the pattern recognises. */
  | { kind: "no-value" };

/**
 * Read the headline value off a page, if it is the report for this month.
 *
 * The title must contain the month name, which binds the *page* to the right
 * calendar month. The year is bound separately, because ISM redesigned the
 * page sometime in 2024 and dropped the year from <title> — older captures had
 * "October 2014 Manufacturing ISM Report On Business", newer ones just
 * "October". The body must literally contain "{Month} {Year}" somewhere; that
 * clause survived the redesign.
 */
export function readHeadlinePage(
  html: string,
  { year, month }: YearMonth,
  valueRe: RegExp,
): PageReading {
  const name = MONTH_NAMES[month - 1]!;
  const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").toLowerCase();
  const inBody = `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
  const rightMonth = title.includes(name) && html.includes(inBody);
  if (rightMonth) {
    const value = Number(valueRe.exec(html)?.[1]);
    if (Number.isFinite(value) && value >= 0 && value <= 100) return { kind: "value", value };
  }
  // Only once the page has failed to be a report: the stub test decides how a
  // miss is described, never whether a value is accepted.
  if (isCaptchaStub(html)) return { kind: "captcha" };
  return { kind: rightMonth ? "no-value" : "other-month" };
}

async function extractMonth(
  candidates: readonly CdxRow[],
  target: YearMonth,
  valueRe: RegExp,
  client: WaybackClient,
): Promise<HeadlineRow | Miss> {
  const date = isoMonth(target);
  if (candidates.length === 0) return { date, kind: "capture", reason: "no candidates in window" };

  const unfetched: string[] = [];
  const seen = { captcha: 0, "other-month": 0, "no-value": 0 };
  for (const candidate of candidates) {
    const sourceUrl = captureUrl(candidate);
    const res = await client.page(sourceUrl);
    if (!res.ok) {
      unfetched.push(res.reason);
      if (client.stopped("page")) break;
      continue;
    }
    const reading = readHeadlinePage(res.body, target, valueRe);
    if (reading.kind === "value") return { date, value: reading.value, sourceUrl };
    seen[reading.kind] += 1;
  }

  const parts = [
    seen["no-value"] && `${seen["no-value"]} had this month's report but no value matched`,
    seen["other-month"] && `${seen["other-month"]} showed another month or page`,
    seen.captcha && `${seen.captcha} were reCAPTCHA stubs`,
    unfetched.length && `${unfetched.length} not fetched (${[...new Set(unfetched)].join("; ")})`,
  ].filter(Boolean);
  return {
    date,
    kind: seen["no-value"] ? "parse" : unfetched.length ? "fetch" : "capture",
    reason: `${candidates.length} candidate(s): ${parts.join(", ")}`,
  };
}

/** argv: [start] [end], each YYYY-MM. Default 2014-09 → two months ago. */
export async function importHeadline(sector: SectorConfig, ctx: RunContext): Promise<number> {
  const { headline } = sector;
  const { argv, client, dataDir, now } = ctx;
  const startYM = argv[0] ?? DEFAULT_START;
  const endYM = argv[1] ?? defaultEndMonth(now());
  const outPath = join(dataDir, headline.file);

  const existing = readRows<HeadlineRow>(outPath);
  const collected = [...existing.values()];

  const months = monthRange(startYM, endYM);
  // Newest first. Some old months have captures that never match, and each run
  // tries them again; if archive.org cuts the run short, this month's report
  // should already be in.
  const todo = months.filter((m) => !existing.has(isoMonth(m))).reverse();
  console.log(
    `${sector.label} headline: ${months.length} month(s) from ${startYM} → ${endYM}\n` +
      `  ${existing.size} already collected (will skip)\n` +
      `  ${todo.length} to fetch`,
  );

  const { modernByMonth, legacy } = await loadSnapshotIndex(sector, ctx);

  function flush() {
    collected.sort((a, b) => a.date.localeCompare(b.date));
    const out = {
      id: headline.id,
      title: headline.title,
      source: headline.source,
      units: "Index",
      provenance: "wayback-archive",
      lastVerifiedAt: now().toISOString().slice(0, 10),
      observations: collected,
    };
    writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  }

  console.log(`\nPhase 2 — extracting ${headline.valueLabel} from snapshot pages`);
  const misses: Miss[] = [];
  const skipped: string[] = [];
  for (const [i, target] of todo.entries()) {
    const date = isoMonth(target);
    // Modern URLs first. Fall back to the legacy page only when they had no
    // captures in the window at all (a genuine miss, not a failed fetch).
    const modern = filterToReleaseWindow(modernByMonth.get(MONTH_NAMES[target.month - 1]!)!, target);
    const candidates = modern.length > 0 ? modern : filterToReleaseWindow(legacy, target);
    if (candidates.length > 0 && client.stopped("page")) {
      skipped.push(date);
      continue;
    }
    const result = await extractMonth(candidates, target, headline.valueRe, client);
    const progress = `  [${i + 1}/${todo.length}] ${date}`;
    if ("value" in result) {
      collected.push(result);
      flush();
      console.log(`${progress}  ${headline.valueLabel}=${result.value.toFixed(1)}  ✓`);
    } else {
      misses.push(result);
      console.log(`${progress}  ${result.reason}  ✗`);
    }
  }

  flush();
  const added = collected.length - existing.size;
  console.log(`\nWrote ${collected.length} observation(s) to data/${headline.file}, ${added} new.`);
  return reportRun({ client, label: `${sector.label} headline`, added, misses, skipped });
}
