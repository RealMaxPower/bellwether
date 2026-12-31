/**
 * Fetch real PMI series from FRED and write to data/fred/*.json. Replaces the
 * synthetic snapshots produced by generate-synthetic-data.mjs.
 *
 *   FRED_API_KEY=... npx tsx scripts/fetch-fred.ts
 *
 * FRED is free; register at https://fred.stlouisfed.org/docs/api/api_key.html.
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Auto-load .env.local so `npm run refresh-data` matches what SETUP.md
// promises. Node 20.6+ ships process.loadEnvFile natively; on older
// runtimes we fall through to whatever's already in the environment.
const envFile = resolve(process.cwd(), ".env.local");
if (
  existsSync(envFile) &&
  typeof (process as { loadEnvFile?: (p: string) => void }).loadEnvFile === "function"
) {
  (process as { loadEnvFile: (p: string) => void }).loadEnvFile(envFile);
}

// FRED dropped the ISM PMI series (NAPM and the five subindices) in 2016 when
// ISM tightened redistribution licensing. The project's primary signal is now
// INDPRO — Industrial Production: Total Index — which FRED has carried since
// 1919 and updates monthly. (IPMAN, the manufacturing-only cut, only covers
// 1972→present.) PMI lives on as a secondary hand-curated series; see
// data/fred/NAPM.json's provenance field.
//
// `units` is only a fallback: the value written comes from FRED's own series
// metadata, because the Fed moves the G.17 base year in some annual revisions
// (2017=100 became 2022=100 on 2026-11-24) and a hard-coded label then
// describes the wrong index.
const SERIES = [
  {
    id: "INDPRO",
    title: "Industrial Production: Total Index",
    units: "Index 2022=100",
  },
  {
    id: "IPMAN",
    title: "Industrial Production: Manufacturing",
    units: "Index 2022=100",
  },
  { id: "FEDFUNDS", title: "Effective Federal Funds Rate", units: "Percent" },
] as const;

const apiKey = process.env.FRED_API_KEY;
if (!apiKey) {
  console.error("FRED_API_KEY is required. Add it to .env.local and re-run.");
  process.exit(1);
}

const dataDir = resolve(process.cwd(), "data", "fred");
mkdirSync(dataDir, { recursive: true });

type FredObservation = { date: string; value: string };
type FredResponse = { observations: FredObservation[] };

type FredFetchResult = {
  observations: { date: string; value: number }[];
} & FredMetadata;

type FredMetadata = { vintage?: string; units?: string };

function endpoint(path: string, params: Record<string, string>): URL {
  const url = new URL(`https://api.stlouisfed.org/fred/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("api_key", apiKey!);
  url.searchParams.set("file_type", "json");
  return url;
}

/**
 * The series' units, and the date FRED last published it, from /fred/series.
 *
 * `vintage` is `last_updated`, NOT `realtime_end` from the observations
 * response, which is what this used to store: on a query that passes no
 * realtime_start/realtime_end, FRED echoes back today's date, so `vintage`
 * merely repeated `lastVerifiedAt` and told you nothing about which release
 * the numbers came from. Verified 2026-09-06 — all three series returned
 * realtime_end 2026-09-06, while last_updated correctly separated the Fed G.17
 * (INDPRO and IPMAN, both 2026-08-18, 48 seconds apart) from FEDFUNDS
 * (2026-09-01).
 */
async function fetchMetadata(id: string): Promise<FredMetadata> {
  const res = await fetch(endpoint("series", { series_id: id }));
  if (!res.ok) {
    // Missing metadata is not worth failing a refresh over.
    console.warn(
      `  ! ${id}: series metadata HTTP ${res.status} — vintage omitted, default units used`,
    );
    return {};
  }
  const json = (await res.json()) as {
    seriess?: { last_updated?: string; units?: string }[];
  };
  const series = json.seriess?.[0];
  // "2026-08-18 08:20:15-05" -> "2026-08-18", matching the file's date format.
  return { vintage: series?.last_updated?.slice(0, 10), units: series?.units };
}

async function fetchSeries(id: string): Promise<FredFetchResult> {
  const res = await fetch(
    endpoint("series/observations", { series_id: id, observation_start: "1948-01-01" }),
  );
  if (!res.ok) {
    throw new Error(`FRED ${id}: HTTP ${res.status}`);
  }
  const json = (await res.json()) as FredResponse;
  const observations = json.observations
    .filter((o) => o.value !== ".")
    .map((o) => ({
      // FRED returns YYYY-MM-DD; normalize to first-of-month
      date: `${o.date.slice(0, 7)}-01`,
      value: Number(o.value),
    }));
  return { observations, ...(await fetchMetadata(id)) };
}

const TODAY = new Date().toISOString().slice(0, 10);

async function main() {
  for (const series of SERIES) {
    console.log(`Fetching ${series.id}...`);
    const { observations, vintage, units = series.units } = await fetchSeries(series.id);
    writeFileSync(
      resolve(dataDir, `${series.id}.json`),
      JSON.stringify(
        {
          id: series.id,
          title: series.title,
          source: "FRED (Federal Reserve Bank of St. Louis)",
          units,
          provenance: "fred",
          lastVerifiedAt: TODAY,
          ...(vintage ? { vintage } : {}),
          observations,
        },
        null,
        2,
      ),
    );
    console.log(
      `  ${observations.length} observations · vintage ${vintage ?? "n/a"} · ${units}`,
    );
  }

  // USREC — recession periods are derived from NBER but the FRED USREC binary
  // series isn't ideal for our use. We keep the hand-curated period list.
  console.log("USREC periods are hand-curated in data/fred/USREC.json — leaving alone.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
