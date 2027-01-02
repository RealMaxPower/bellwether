/**
 * Verify the NBER citation chain in data/fred/USREC.json:
 *  1. every period has a sourceUrl pointing at NBER (nber.org)
 *  2. each sourceUrl returns a non-error response (HEAD request)
 *
 * We deliberately do NOT try to re-derive recession dates from NBER's HTML —
 * that's brittle and unnecessary. The point is to keep the citation chain
 * intact: if NBER moves a URL, we want to know.
 *
 * A failure here has to mean "NBER moved the page", not "the network
 * hiccuped": this runs at the end of the monthly refresh, after up to an hour
 * of scraping, and one dropped connection used to fail the whole job. So each
 * request has a timeout, transient failures are retried, and each distinct URL
 * is requested once (nine of the twelve periods cite the same page).
 *
 *   npx tsx scripts/verify-nber.ts
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Period = { peak: string; trough: string; label?: string; sourceUrl: string };
type UsRec = { periods: Period[] };

const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 4_000;

type Probe = { ok: true; status: number } | { ok: false; reason: string };

function sleep(ms: number) {
  return new Promise<void>((res) => setTimeout(res, ms));
}

async function requestOnce(url: string): Promise<Response> {
  // HEAD first; some NBER pages reject HEAD, fall back to GET in that case.
  let res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 405 || res.status === 403) {
    res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS) });
  }
  return res;
}

/**
 * Retries what can clear on its own — a thrown fetch (DNS, reset, timeout),
 * 408, 429 and 5xx. A 404 or 410 is the thing this script exists to catch, so
 * it is reported at once.
 */
async function probe(url: string): Promise<Probe> {
  let reason = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const res = await requestOnce(url);
      if (res.ok) return { ok: true, status: res.status };
      reason = `HTTP ${res.status}`;
      const transient = res.status === 408 || res.status === 429 || res.status >= 500;
      if (!transient) return { ok: false, reason };
    } catch (err) {
      // Node's fetch reports every network failure as "fetch failed"; the
      // useful part (ENOTFOUND, ECONNRESET, a timeout) is on `cause`.
      const cause = (err as { cause?: { code?: string; message?: string } }).cause;
      const detail = cause?.code ?? cause?.message;
      reason = `fetch error: ${(err as Error).message}${detail ? ` (${detail})` : ""}`;
    }
    if (attempt < MAX_ATTEMPTS) {
      console.warn(`retry ${attempt}/${MAX_ATTEMPTS - 1}  ${reason} on ${url}`);
      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
  return { ok: false, reason: `${reason} after ${MAX_ATTEMPTS} attempts` };
}

const usrec = JSON.parse(
  readFileSync(resolve(process.cwd(), "data", "fred", "USREC.json"), "utf8"),
) as UsRec;

// Wrapped in main() rather than using top-level await: tsx transpiles these
// scripts to CJS (package.json has no "type": "module"), where top-level
// await is a hard build error.
async function main() {
  let failures = 0;
  const probed = new Map<string, Probe>();

  for (const period of usrec.periods) {
    if (!period.sourceUrl) {
      console.error(`FAIL  ${period.peak}–${period.trough}  missing sourceUrl`);
      failures += 1;
      continue;
    }
    if (!/^https?:\/\/(www\.)?nber\.org\b/.test(period.sourceUrl)) {
      console.error(
        `FAIL  ${period.peak}–${period.trough}  sourceUrl is not on nber.org: ${period.sourceUrl}`,
      );
      failures += 1;
      continue;
    }
    let result = probed.get(period.sourceUrl);
    if (!result) {
      result = await probe(period.sourceUrl);
      probed.set(period.sourceUrl, result);
    }
    if (result.ok) {
      console.log(`OK    ${period.peak}–${period.trough}  ${result.status}  ${period.sourceUrl}`);
    } else {
      console.error(
        `FAIL  ${period.peak}–${period.trough}  ${result.reason} on ${period.sourceUrl}`,
      );
      failures += 1;
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} NBER citation(s) failed verification.`);
    process.exit(1);
  }

  console.log(`\nAll ${usrec.periods.length} NBER citations verified.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
