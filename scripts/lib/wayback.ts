/**
 * Talking to the Wayback Machine, for all six scripts/import-wayback-*.ts
 * importers.
 *
 * Each importer used to carry its own copy of this code, so a fix reached only
 * the copies someone remembered (b211dce fixed ISM's URL rename in two of
 * six). The importers are now a few lines each: what differs between
 * Manufacturing and Services is in wayback-sectors.ts, what the three kinds of
 * importer do is in wayback-headline.ts, wayback-subindices.ts and
 * wayback-industries.ts, and everything that touches the network is here.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { CdxRow } from "./cdx-index";
import { sleep } from "./sleep";

const USER_AGENT = "BellwetherEduFetch/1.0 (educational, non-commercial)";

/** Pause after every page request, and the longer one after every CDX query. */
const PAGE_PAUSE_MS = 2_500;
const CDX_PAUSE_MS = 5_000;

/** Wait before retrying a 503 or a dropped connection: 8s, 16s, 24s. */
const RETRY_DELAY_MS = 8_000;

/**
 * After a burst of requests, archive.org refuses an IP address with HTTP 429.
 * Three in a row, with waits between them, means this run is over: further
 * requests are likely to be refused too, and may extend the block.
 */
const REFUSAL_LIMIT = 3;
/** Wait after a 429 that carries no Retry-After: 60s, then 120s. */
const REFUSAL_DELAY_MS = 60_000;
/** Asked to wait longer than this, stop: the refresh job has 90 minutes. */
const MAX_RETRY_AFTER_MS = 5 * 60_000;

/**
 * Give up on an endpoint after this many URLs in a row got no usable answer,
 * each after its own retries. A blocked IP can also show up as dropped
 * connections, with no 429 to read.
 */
const FAILURE_LIMIT = 5;

/**
 * The CDX index and the archived pages fail separately: the index can be down
 * while pages still load, and the importers can work from the previous index.
 * A 429 is about our address, so it stops both.
 */
type Endpoint = "cdx" | "page";

export type FetchResult = { ok: true; body: string } | { ok: false; reason: string };

export interface WaybackClient {
  /** One archived page. Resolves after the pause that follows each request. */
  page(url: string): Promise<FetchResult>;
  /** One CDX query. Resolves after the pause that follows each request. */
  cdx(url: string): Promise<FetchResult>;
  /** Why no more requests are being sent to this endpoint, or null. */
  stopped(endpoint: Endpoint): string | null;
}

/** Milliseconds asked for by a Retry-After header (seconds or an HTTP date). */
export function parseRetryAfter(header: string | null, nowMs: number): number | null {
  if (header === null) return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

type Attempt =
  | { kind: "ok"; body: string }
  | { kind: "refused"; retryAfterMs: number | null }
  /** Worth retrying: 503, or no complete response at all. */
  | { kind: "unavailable"; reason: string }
  /** An answer, just not a page: 404, 403. Retrying will not change it. */
  | { kind: "rejected"; reason: string };

/**
 * @param maxRetries extra attempts per URL after the first.
 */
export function createWaybackClient(options: {
  maxRetries: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}): WaybackClient {
  const { maxRetries, fetch: doFetch = fetch, sleep: wait = sleep, now = Date.now } = options;

  const stop: Record<Endpoint, string | null> = { cdx: null, page: null };
  const failuresInARow: Record<Endpoint, number> = { cdx: 0, page: 0 };
  let refusalsInARow = 0;

  async function attempt(url: string): Promise<Attempt> {
    try {
      const res = await doFetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (res.ok) return { kind: "ok", body: await res.text() };
      if (res.status === 429) {
        return {
          kind: "refused",
          retryAfterMs: parseRetryAfter(res.headers.get("retry-after"), now()),
        };
      }
      const reason = `HTTP ${res.status}`;
      return { kind: res.status === 503 ? "unavailable" : "rejected", reason };
    } catch (err) {
      // Node reports every network failure as "fetch failed"; what happened
      // (ECONNREFUSED, a redirect loop) is on `cause`.
      const cause = (err as { cause?: { code?: string; message?: string } }).cause;
      const detail = cause?.code ?? cause?.message ?? (err as Error).message;
      return { kind: "unavailable", reason: `no response, ${detail}` };
    }
  }

  function refuse(reason: string): FetchResult {
    stop.cdx = stop.page = reason;
    return { ok: false, reason: "refused, HTTP 429" };
  }

  async function get(url: string, endpoint: Endpoint): Promise<FetchResult> {
    let reason = "";
    for (let tries = 1; tries <= maxRetries + 1; tries += 1) {
      const got = await attempt(url);

      if (got.kind === "ok" || got.kind === "rejected") {
        refusalsInARow = 0;
        failuresInARow[endpoint] = 0;
        return got.kind === "ok" ? { ok: true, body: got.body } : { ok: false, reason: got.reason };
      }

      if (got.kind === "refused") {
        refusalsInARow += 1;
        reason = "refused, HTTP 429";
        const asked = got.retryAfterMs;
        if (asked !== null && asked > MAX_RETRY_AFTER_MS) {
          return refuse(
            `archive.org refused the request (HTTP 429) and asked for a ${Math.round(asked / 60_000)}-minute wait`,
          );
        }
        if (refusalsInARow >= REFUSAL_LIMIT) {
          return refuse(`archive.org refused ${refusalsInARow} requests in a row (HTTP 429)`);
        }
        // Wait even when this URL has no tries left: the next one is refused
        // just the same if it goes out straight away.
        const delay = Math.max(RETRY_DELAY_MS * tries, asked ?? REFUSAL_DELAY_MS * refusalsInARow);
        console.warn(`    ! archive.org refused the request; waiting ${Math.round(delay / 1000)}s`);
        await wait(delay);
        continue;
      }

      reason = got.reason;
      if (tries <= maxRetries) await wait(RETRY_DELAY_MS * tries);
    }

    failuresInARow[endpoint] += 1;
    if (failuresInARow[endpoint] >= FAILURE_LIMIT) {
      stop[endpoint] =
        `archive.org gave no usable answer to ${failuresInARow[endpoint]} ` +
        `${endpoint === "cdx" ? "index queries" : "pages"} in a row (last: ${reason})`;
    }
    return { ok: false, reason };
  }

  async function paced(url: string, endpoint: Endpoint, pauseMs: number): Promise<FetchResult> {
    if (stop[endpoint]) return { ok: false, reason: "not requested" };
    const result = await get(url, endpoint);
    if (!stop[endpoint]) await wait(pauseMs);
    return result;
  }

  return {
    page: (url) => paced(url, "page", PAGE_PAUSE_MS),
    cdx: (url) => paced(url, "cdx", CDX_PAUSE_MS),
    stopped: (endpoint) => stop[endpoint],
  };
}

/**
 * Captures of `targetUrl` in a date window, oldest first.
 *
 * null means "could not answer" (network error, non-2xx, unparseable body);
 * [] means "Wayback genuinely has no matching captures". Collapsing both to []
 * made a transient archive.org failure indistinguishable from a URL that was
 * never archived, which is how a cached index silently got zeroed.
 */
export async function cdxQuery(
  client: WaybackClient,
  targetUrl: string,
  windowStart: string,
  windowEnd: string,
): Promise<CdxRow[] | null> {
  const res = await client.cdx(
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(targetUrl)}` +
      `&from=${windowStart}&to=${windowEnd}` +
      `&filter=statuscode:200&collapse=digest&output=json&limit=1000`,
  );
  if (!res.ok) return null;
  const text = res.body.trim();
  if (!text || text === "[]") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  if (parsed.length < 2) return [];
  // The first row is the column names.
  const rows = parsed.slice(1) as unknown[][];
  return rows
    .map((r) => ({ timestamp: String(r[1]), original: String(r[2]) }))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/**
 * The page URL for a capture. Wayback's CDX `original` field sometimes has
 * doubled slashes (e.g. `http://www.ism.ws//ismreport//mfgrob.cfm`). Collapse
 * them while preserving every `://` separator (the wrapping web.archive.org
 * one and the inner ism.ws one).
 */
export function captureUrl(row: CdxRow): string {
  return `https://web.archive.org/web/${row.timestamp}/${row.original}`.replace(
    /(?<!:)\/{2,}/g,
    "/",
  );
}

/** A real report has tens of thousands of characters of readable text. */
const STUB_MAX_TEXT_LENGTH = 2_000;

/**
 * Whether a page is ISM's own reCAPTCHA challenge rather than a report. The
 * archive's crawler is sometimes served one, with status 200, so the capture
 * looks usable until it is read.
 *
 * Naming a captcha is not enough on its own — a real page can load the script
 * for a form — so the page must also have almost no text. Size is measured on
 * the readable text, not the file, because playback adds the archive's own
 * toolbar and scripts.
 */
export function isCaptchaStub(html: string): boolean {
  if (!/captcha/i.test(html)) return false;
  const text = html
    .replace(/<!--\s*BEGIN WAYBACK TOOLBAR INSERT[\s\S]*?END WAYBACK TOOLBAR INSERT\s*-->/gi, " ")
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");
  return text.length < STUB_MAX_TEXT_LENGTH;
}

/**
 * Why a month produced no row. The three call for different action, and used to
 * be reported alike as "none matched title + regex", which reads as a parser
 * break even when archive.org had refused every request.
 */
export type MissKind =
  /** archive.org did not serve the page. Run again later. */
  | "fetch"
  /** Nothing archived yet, or only stubs and other months' reports. */
  | "capture"
  /** The right report was read and the patterns did not match it. */
  | "parse";

export interface Miss {
  date: string;
  kind: MissKind;
  reason: string;
}

const MISS_HEADINGS: Record<MissKind, string> = {
  fetch: "not fetched — archive.org did not serve the page; not a parser problem",
  capture: "without a usable capture yet",
  parse: "fetched but not parsed — ISM may have reworded the page; compare it with the patterns",
};

export interface RunContext {
  dataDir: string;
  /** Command-line arguments after the script name. */
  argv: readonly string[];
  now: () => Date;
  client: WaybackClient;
}

/**
 * Rows a data file already holds, by date. The importers are append-only:
 * these are kept as they are and only missing months are fetched. Empty if
 * the file does not exist or cannot be read, which rebuilds it.
 */
export function readRows<Row extends { date: string }>(file: string): Map<string, Row> {
  if (!existsSync(file)) return new Map();
  try {
    const { observations } = JSON.parse(readFileSync(file, "utf8")) as { observations?: Row[] };
    return new Map((observations ?? []).map((row) => [row.date, row]));
  } catch {
    return new Map();
  }
}

/** Show a line on the workflow run's summary page as well as in the log. */
export function annotate(message: string) {
  if (process.env.GITHUB_ACTIONS === "true") {
    console.log(`::warning title=Wayback import::${message}`);
  }
}

/**
 * Print what the run missed, grouped by cause, and return the exit status.
 *
 * Stopping early is a failure only if the run added nothing. If it did add a
 * month, the next importer in the same workflow step still has to run: the
 * headline and subindex files must end on the same month, or the strict checks
 * reject the whole refresh.
 */
export function reportRun(params: {
  client: WaybackClient;
  label: string;
  added: number;
  misses: readonly Miss[];
  /** Months never attempted because the run stopped. */
  skipped: readonly string[];
}): number {
  const { client, label, added, misses, skipped } = params;

  for (const kind of ["fetch", "capture", "parse"] as const) {
    const group = misses.filter((m) => m.kind === kind);
    if (group.length === 0) continue;
    console.log(`\n${group.length} month(s) ${MISS_HEADINGS[kind]}:`);
    // One line per reason: the 2015-04 → 2020-05 gap alone is 62 months of
    // "no candidates in window", which would bury anything else.
    const byReason = new Map<string, string[]>();
    for (const m of group) byReason.set(m.reason, [...(byReason.get(m.reason) ?? []), m.date]);
    for (const [reason, dates] of byReason) {
      const sorted = dates.map((d) => d.slice(0, 7)).sort();
      const which =
        sorted.length <= 3
          ? sorted.join(", ")
          : `${sorted.length} months between ${sorted[0]} and ${sorted.at(-1)}`;
      console.log(`  ${which}: ${reason}`);
    }
    if (kind === "parse") {
      annotate(
        `${label}: ${group.map((m) => m.date.slice(0, 7)).join(", ")} fetched but not parsed.`,
      );
    }
  }

  const stop = client.stopped("page");
  if (!stop) return 0;
  const message =
    `${label}: stopped early because ${stop}. ` +
    `${skipped.length} month(s) not attempted, ${added} added. Run it again in a day or so.`;
  console.error(`\n${message}`);
  annotate(message);
  return added === 0 ? 1 : 0;
}

/** Entry point shared by the six scripts. */
export function runImporter(
  run: (ctx: RunContext) => Promise<number>,
  options: { maxRetries: number },
): void {
  run({
    dataDir: resolve(process.cwd(), "data"),
    argv: process.argv.slice(2),
    now: () => new Date(),
    client: createWaybackClient(options),
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
