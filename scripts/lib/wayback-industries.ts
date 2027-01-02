/**
 * The industry importer: which industries ISM listed as growing and
 * contracting each month, read off the capture wayback-headline.ts verified.
 * This is what the 18 Pandemic-regime cells of each heatmap are computed from.
 *
 * ISM pages list industries for the headline index ("industries reporting
 * growth in {Month}: A; B; C…") and again for each subindex ("growth in new
 * orders in {Month}: …"). We want only the overall list. The parser, and every
 * wording it knows, is in industry-lists.ts.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  EMPTY_CONTRACTION_MIN_HEADLINE,
  extractOverallLists,
  makeNormalizer,
  pageText,
} from "./industry-lists";
import { isCaptchaStub, readRows, reportRun, type Miss, type RunContext } from "./wayback";
import type { HeadlineRow } from "./wayback-headline";
import type { SectorConfig } from "./wayback-sectors";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface IndustryRow {
  date: string;
  growing: string[];
  contracting: string[];
  sourceUrl: string;
}

/**
 * argv: stored rows are reused as-is, which is what makes the monthly run
 * cheap. That also means a parser fix reaches only months fetched *after* it:
 * --rebuild-from=YYYY-MM-DD drops stored rows from that month on so they are
 * re-extracted, and --rebuild drops all of them.
 */
export async function importIndustries(sector: SectorConfig, ctx: RunContext): Promise<number> {
  const { headline, industries } = sector;
  const { argv, client, dataDir, now } = ctx;
  const headlinePath = join(dataDir, headline.file);
  const outPath = join(dataDir, industries.file);

  if (!existsSync(headlinePath)) {
    console.error(`data/${headline.file} missing — run npm run ${headline.npmScript} first.`);
    return 1;
  }
  const { observations: headlines } = JSON.parse(readFileSync(headlinePath, "utf8")) as {
    observations: HeadlineRow[];
  };
  const { industries: canonical } = JSON.parse(
    readFileSync(join(dataDir, industries.sectorsFile), "utf8"),
  ) as { industries: string[] };
  const normalize = makeNormalizer(canonical, industries.aliases);

  const rebuildFrom = argv.includes("--rebuild")
    ? "0000-00-00"
    : argv.find((a) => a.startsWith("--rebuild-from="))?.slice("--rebuild-from=".length);
  const existing = readRows<IndustryRow>(outPath);
  if (rebuildFrom) {
    for (const date of [...existing.keys()]) if (date >= rebuildFrom) existing.delete(date);
    console.log(`Rebuilding rows dated >= ${rebuildFrom} (stored rows before it are kept).`);
  }
  const collected = [...existing.values()];

  const targets = headlines.filter((o) => !existing.has(o.date));
  console.log(
    `${sector.label} industries: ${headlines.length} headline row(s) · ` +
      `${existing.size} already collected · ${targets.length} to fetch`,
  );

  function flush() {
    collected.sort((a, b) => a.date.localeCompare(b.date));
    const out = {
      id: industries.id,
      title: industries.title,
      source: industries.source,
      provenance: "wayback-archive",
      lastVerifiedAt: now().toISOString().slice(0, 10),
      industries: canonical,
      observations: collected,
    };
    writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  }

  const misses: Miss[] = [];
  const skipped: string[] = [];
  const unknownNames = new Map<string, number>();
  // Months where the growth list parsed but the contraction list came back
  // empty, whether or not the headline makes that believable.
  const noContraction: string[] = [];
  let parsed = 0;

  for (const [i, { date, value: pmi, sourceUrl }] of targets.entries()) {
    if (client.stopped("page")) {
      skipped.push(date);
      continue;
    }
    const miss = (kind: Miss["kind"], reason: string) => {
      misses.push({ date, kind, reason });
      console.log(`  [${i + 1}/${targets.length}] ${date}  ${reason}  ✗`);
    };

    const res = await client.page(sourceUrl);
    if (!res.ok) {
      miss("fetch", `not fetched (${res.reason})`);
      continue;
    }
    const monthName = MONTH_NAMES[Number(date.slice(5, 7)) - 1]!;
    const { growing, contracting, unknown } = extractOverallLists(
      pageText(res.body),
      monthName,
      normalize,
    );
    if (growing.length === 0 && contracting.length === 0) {
      if (isCaptchaStub(res.body)) miss("capture", "capture is a reCAPTCHA stub");
      else miss("parse", "no overall lists matched");
      continue;
    }
    parsed += 1;
    for (const u of unknown) unknownNames.set(u, (unknownNames.get(u) ?? 0) + 1);

    if (contracting.length === 0) {
      noContraction.push(date);
      // Storing the row would pin the month toward +100 on the heatmap, fail
      // the data checks, and stop a parser fix from reaching it. Left out, it
      // is simply tried again next run.
      if (pmi < EMPTY_CONTRACTION_MIN_HEADLINE) {
        miss("parse", `no contracting industries found, but the headline is only ${pmi}`);
        continue;
      }
    }

    collected.push({ date, growing, contracting, sourceUrl });
    flush();
    console.log(
      `  [${i + 1}/${targets.length}] ${date}  +${growing.length} grow / -${contracting.length} contract` +
        (unknown.length > 0 ? `  (${unknown.length} unmatched name(s))` : "") +
        `  ✓`,
    );
  }

  flush();
  const added = collected.length - existing.size;
  console.log(`\nWrote ${collected.length} row(s) to data/${industries.file}, ${added} new.`);
  if (unknownNames.size > 0) {
    console.log(
      `\n${unknownNames.size} unmatched industry name(s) across the run — extend the aliases in wayback-sectors.ts:`,
    );
    const sorted = [...unknownNames].sort((a, b) => b[1] - a[1]);
    for (const [name, count] of sorted) console.log(`  ${count}× "${name}"`);
  }
  if (noContraction.length > 0) {
    console.log(
      `\n${noContraction.length} of ${parsed} parsed month(s) listed no contracting industries:\n` +
        `  ${noContraction.join(", ")}`,
    );
  }
  const code = reportRun({
    client,
    label: `${sector.label} industries`,
    added,
    misses,
    skipped,
  });

  // The per-month check above believes an empty list in a strong month. A
  // whole run of them is a different signal: ISM has changed its phrasing.
  if (parsed >= 3 && noContraction.length === parsed) {
    console.error(
      `\nERROR: all ${parsed} parsed month(s) came back with zero contracting industries.\n` +
        `That is a phrasing regression, not an economy where nothing ever contracts.\n` +
        `Compare a source page against the patterns in scripts/lib/industry-lists.ts.`,
    );
    return 1;
  }
  return code;
}
