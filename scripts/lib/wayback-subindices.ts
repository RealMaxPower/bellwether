/**
 * The subindex importer: the component values for every month whose headline
 * wayback-headline.ts has already verified, read off the same capture.
 *
 * Writes one denormalized row per page. The patterns are in subindex-match.ts.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { matchSubindex } from "./subindex-match";
import { isCaptchaStub, readRows, reportRun, type Miss, type RunContext } from "./wayback";
import type { HeadlineRow } from "./wayback-headline";
import type { SectorConfig } from "./wayback-sectors";

/** date, composite, one number per subindex, sourceUrl — in that order. */
type SubindexRow = { date: string } & Record<string, string | number>;

function readSubindex(html: string, name: string): number | null {
  const value = Number(matchSubindex(name, html)?.[1]);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
}

/** argv: [prefix], e.g. "2024" for just the rows whose date starts with 2024. */
export async function importSubindices(sector: SectorConfig, ctx: RunContext): Promise<number> {
  const { headline, subindices } = sector;
  const { argv, client, dataDir, now } = ctx;
  const headlinePath = join(dataDir, headline.file);
  const outPath = join(dataDir, subindices.file);
  const datePrefix = argv[0] ?? "";

  if (!existsSync(headlinePath)) {
    console.error(
      `data/${headline.file} not found. Run \`npm run ${headline.npmScript}\` first.`,
    );
    return 1;
  }
  const { observations: headlines } = JSON.parse(readFileSync(headlinePath, "utf8")) as {
    observations: HeadlineRow[];
  };

  const existing = readRows<SubindexRow>(outPath);
  const collected = [...existing.values()];
  const targets = headlines.filter((o) => !existing.has(o.date) && o.date.startsWith(datePrefix));
  console.log(
    `${sector.label} subindices: ${headlines.length} headline row(s) in ${headline.file}\n` +
      `  ${existing.size} already collected (will skip)\n` +
      `  ${targets.length} to fetch` +
      (datePrefix ? ` (filter: dates starting ${datePrefix})` : ""),
  );

  function flush() {
    collected.sort((a, b) => a.date.localeCompare(b.date));
    const out = {
      id: subindices.id,
      title: subindices.title,
      source: subindices.source,
      units: "Index",
      provenance: "wayback-archive",
      lastVerifiedAt: now().toISOString().slice(0, 10),
      observations: collected,
    };
    writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  }

  const misses: Miss[] = [];
  const skipped: string[] = [];
  for (const [i, { date, value: composite, sourceUrl }] of targets.entries()) {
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
    const values = subindices.names.map(
      ({ key, name }) => [key, readSubindex(res.body, name)] as const,
    );
    const missing = values.filter(([, v]) => v === null).map(([key]) => key);
    if (missing.length > 0) {
      // A component that is absent drops the whole month: see matchSubindex().
      if (isCaptchaStub(res.body)) miss("capture", "capture is a reCAPTCHA stub");
      else miss("parse", `missing ${missing.join(",")}`);
      continue;
    }

    collected.push({ date, composite, ...Object.fromEntries(values), sourceUrl } as SubindexRow);
    flush();
    console.log(
      `  [${i + 1}/${targets.length}] ${date}  ${values.map(([k, v]) => `${k}=${v}`).join(" ")}  ✓`,
    );
  }

  flush();
  const added = collected.length - existing.size;
  console.log(`\nWrote ${collected.length} row(s) to data/${subindices.file}, ${added} new.`);
  return reportRun({ client, label: `${sector.label} subindices`, added, misses, skipped });
}
