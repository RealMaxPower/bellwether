# Contributing to Bellwether's data layer

Bellwether's accuracy claims are only as good as this checklist. Read it before opening a PR that touches anything under `data/` or `src/lib/content/`.

## Refreshing the Wayback PMI archive (2014-09 → present)

Each row in `data/pmi-wayback.json` cites a primary ISM Manufacturing Report on Business page captured by the Internet Archive. The script (`npm run import-wayback`) does the heavy lifting:

```
npm run import-wayback                      # fills 2014-09 → ~2 months ago
npm run import-wayback 2024-01 2024-12      # explicit range
```

For each calendar month it:
1. CDX-queries Wayback for snapshots in the release window (the 30-45 days after ISM publishes the report — the first business day of the following month).
2. Queries both modern URL eras — `ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/pmi/{month}/` (2018-mid → 2025-07) and `.../ism-pmi-reports/pmi/{month}/` (2025-08 → present, after ISM renamed the path segment) — then falls back to the legacy `ism.ws/ISMReport/MfgROB.cfm` rotating page (pre-2018 era). The old URLs now 301 to the new ones, and the CDX query filters to `statuscode:200`, so querying only the old path silently returned nothing from 2025-08 onward and froze both scrapers at 2025-07 for a year. Add a new segment here if ISM renames it again.
3. Walks snapshots in chronological order, taking the earliest one whose `<title>` contains both the expected month name and year. This guards against the legacy rotating page still showing the *previous* month's content on its earliest captures of the release window.
4. Extracts the value with the sector's `valueRe` in [`scripts/lib/wayback-sectors.ts`](../scripts/lib/wayback-sectors.ts) — handles the common one-decimal form ("60.7 percent"), ISM's occasional whole-number form ("59 percent") and a qualifier before the number ("an all-time high of 63.7 percent").
5. Records `sourceUrl = https://web.archive.org/web/{timestamp}/{ism_url}` — a stable, primary-source citation that doesn't decay even if ISM later restructures or pulls the live page.

Wayback rate-limits hard. The script waits 2.5s after each page and 5s after each CDX query. A full backfill takes 20 minutes or more. Re-runs are append-only — already-collected months are skipped, so it's safe to re-run with a wider range. Missing months are tried newest first.

All six Wayback importers share their code: [`scripts/lib/wayback.ts`](../scripts/lib/wayback.ts) talks to archive.org, `wayback-headline.ts`, `wayback-subindices.ts` and `wayback-industries.ts` beside it do the work, and everything that differs between Manufacturing and Services is in `wayback-sectors.ts`.

**At the end of a run, missed months are listed under one of three causes:**
- *Not fetched* — archive.org did not serve the page. Nothing is wrong with the parser; run it again later.
- *Without a usable capture yet* — nothing archived in the release window, captures that still showed another month, or captures of ISM's own reCAPTCHA page (status 200, almost no text). Wait for a better capture.
- *Fetched but not parsed* — the right report was read and the pattern did not match. ISM has probably changed the wording: open the capture and compare.

When a month stays missing, fix it by hand: find a snapshot at https://web.archive.org/web/*/ismworld.org/...pmi/{month}/, transcribe the value, and add a row to `data/pmi-curated.csv` with the Wayback URL. Hand rows in `pmi-curated.csv` win over Wayback rows in the merge.

### When archive.org refuses

After a burst of requests, archive.org starts refusing an IP address with HTTP 429. How long that lasts is not documented, so assume further requests extend it. The importers wait as long as the response asks (or 60s, then 120s) and stop after the third refusal in a row, leaving what they already collected in place. The next run picks up where this one stopped.

If you see "stopped early because archive.org refused", leave it alone for a day. Do not re-run straight away, and do not open captures by script to see what is wrong: both send more requests from the refused address. To work on a pattern, save one page from a browser and use it as a test fixture.

The script exits non-zero if it was stopped before adding anything. If it did add a month it exits 0, so the subindex importer still runs: the headline and subindex files have to end on the same month.

## Refreshing the Wayback Services NMI archive (2014-09 → present)

The Services / NMI pipeline mirrors the Manufacturing one above, with three differences:

1. URL pattern targets the `/services/` slug instead of `/pmi/`, and the legacy rotating page is `NonMfgROB.cfm` instead of `MfgROB.cfm`.
2. Headline regex matches either "Services PMI registered N percent" or "NMI registered N percent" (terminology diverged across ISM's August 2020 rename).
3. Series only began in 1997, so there's no parallel of the Manufacturing 1948→2014 historical mirror — the data stack is just Wayback + curated.

```
npm run import-wayback-nmi                      # 2014-09 → ~2 months ago
npm run import-wayback-nmi 2014-09 2014-12      # explicit range
```

Output: `data/nmi-wayback.json`. Subsequent runs are append-only (existing rows are skipped).

For the four headline subindices (Business Activity, New Orders, Employment, Supplier Deliveries):

```
npm run import-wayback-nmi-subindices         # all months in nmi-wayback.json
npm run import-wayback-nmi-subindices 2024    # filter by year
```

Output: `data/nmi-subindices-wayback.json`. The script reads `nmi-wayback.json` for the canonical list of (date, sourceUrl) pairs and re-fetches each Wayback snapshot to extract the four subindex paragraphs, so run the headline scraper first.

The CDX phase-1 cache lives at `data/.wayback-nmi-cdx-cache.json` (24h TTL), parallel to the Manufacturing cache. Commit it alongside data changes — it saves future runs ~65 seconds of rate-limited CDX queries.

Missed months are reported the same way as for Manufacturing.

Subindex extraction lives in [`scripts/lib/subindex-match.ts`](../scripts/lib/subindex-match.ts), shared by both sectors and unit-tested against the real prose that has broken it. A page names each index several times and only one mention carries the month's value, so four patterns are tried most-specific first:

1. **strict** — `{name} Index registered N percent`, ISM's canonical phrasing. A qualifier is allowed before the number ("registered an all-time high of 63.7 percent").
2. **reading** — `... the reading of N percent`, for components that are never "registered". The definite article matters: a bare "reading of" also matches "February's reading of ...".
3. **activity** — `{name} activity ... the index registered N percent`. The only tier that does not require the literal token `Index`, because this phrasing never writes it.
4. **loose** — the fallback, with a tempered token so it cannot drift across a neighbouring `... Index` mention inside one sentence.

Order is the correctness mechanism, not a performance choice — the loose pattern matches something on nearly any page, so anything more precise has to get first refusal.

A component that matches no tier drops the **whole month**, which used to leave a silent hole: the composite check walks subindex rows, so a month with no row was simply never visited. `reconcile-ism.ts` now asserts that every headline month has a subindex row and fails naming the month. If you hit a phrasing none of the four tiers handles, add a tier with a test case rather than hand-editing the JSON — there is no curated overlay for subindices, and a hand row would be re-stamped with `provenance: "wayback-archive"` on the next run.

## Refreshing the industry lists behind /heatmap

```
npm run import-wayback-industries                                   # Manufacturing
npm run import-wayback-nmi-industries                               # Services
npm run import-wayback-industries -- --rebuild-from=2026-07-01      # re-extract stored months
```

These read the growth and contraction lists out of the same captures. Extraction lives in [`scripts/lib/industry-lists.ts`](../scripts/lib/industry-lists.ts), and `industry-lists.test.ts` beside it holds every wording ISM is known to have used.

ISM rewords these sentences without notice, and a wording the parser misses does not raise an error: the contraction list just comes back empty. The heatmap scores an industry by its share of growing months, so an empty contraction list reads as a boom. Two checks guard against that. The importer does not store a month with no contracting industries unless the headline is 55 or higher, and `npm test` fails if one is ever committed. (Every genuine one so far has a headline of 55.3 or higher.)

When the importer reports "no contracting industries found", open the capture, add the sentence to `industry-lists.test.ts`, and extend the pattern until it passes. The month was not stored, so the next run picks it up. To apply a parser fix to months that *were* stored, use `--rebuild-from`.

## Refreshing the historical PMI mirror (1948 → 2014)

The bulk historical series in `data/pmi-historical.json` is mirrored from the Financial Forecast Center page at <https://www.forecasts.org/data/data/NAPM.htm>. That page has been frozen at August 2014 since ISM's June 2016 licensing change, so this is generally a one-shot import — but if the page ever updates or its structure changes, run:

```
npm run import-historical
```

The script fetches the page, regex-extracts the embedded JS array, validates monotonic month-start dates and the 0–100 value range, and spot-checks any overlapping months against `pmi-curated.json` (must be within ±0.5; ISM seasonal-adjustment vintage drift is normally < 0.3). If the spot-check fails the script aborts without writing — investigate before forcing it.

The legal posture is documented in [LICENSING.md](LICENSING.md): the values are facts (Feist), reproduced with attribution to ISM as primary origin and forecasts.org as proximate mirror.

## Curating ISM PMI values (monthly)

FRED no longer carries the ISM Manufacturing PMI (removed June 2016 — see [LICENSING.md](LICENSING.md)). Two paths populate `data/pmi-curated.json` and `data/nmi-curated.json` with real headline values:

### Automatic — PRNewswire press releases (preferred)

ISM publishes every monthly Report on Business to <https://www.prnewswire.com/news/institute-for-supply-management/> on release day. The press-release URL slug encodes the value and the month (e.g. `manufacturing-pmi-at-52-7-april-2026-...`), and the page `<title>` carries the canonical "Manufacturing PMI® at 52.7%; April 2026 ..." formatting that the scraper verifies against the slug.

```
npm run import-prnewswire                      # backfills latest ~18 releases (9 Mfg + 9 Services)
npm run import-prnewswire -- --no-verify       # skip the per-release title check (faster)
```

The scraper:
1. Fetches the ISM listing page on PRNewswire.
2. Parses each release URL into `{ kind, date, value }` — slugs are deterministic and the integer-or-`N-N` decimal is parsed into a float.
3. Fetches each release page, extracts the value from `<title>`, drops any row whose title-value disagrees with the slug.
4. Merges verified rows into `data/pmi-curated.json` and `data/nmi-curated.json` (dedupes by date; new rows win on overlap).
5. Stamps `lastVerifiedAt` to today.

The press-release path covers only headline values, not subindex breakdowns or industry-level growth lists — those still require the Wayback path above. CSV manual entry remains supported for any month the scraper can't recover.

### Manual — CSV (fallback)

1. Open ISM's news feed: <https://www.ismworld.org/supply-management-news-and-reports/news-publications/news-feed/> and find the latest monthly Manufacturing Report on Business release.
2. Copy the headline PMI® value from the first paragraph of the release.
3. Append a row to `data/pmi-curated.csv` (create the file on first run):
   ```
   2026-04-01,49.1,https://www.ismworld.org/.../april-2026/
   ```
   Lines starting with `#` and blank lines are ignored.
4. Run `npm run import-pmi`. The script validates each row and merges it into `data/pmi-curated.json` (CSV rows win on overlap), keeping months that exist only in the JSON — the PRNewswire importer writes there directly — and updates `lastVerifiedAt`. To remove a month, delete it from both files.
5. Commit both `data/pmi-curated.csv` and `data/pmi-curated.json`. The homepage's PMI snapshot panel renders automatically once the file has at least one observation.

Schema enforces `provenance: "hand-curated"` and a per-observation `sourceUrl` — no value ships without a citation, regardless of which path produced the row. Subindices are not curated this way (their per-month values aren't always quoted in ISM news releases) and remain gated on ISM redistribution licensing.

## Refreshing FRED series (monthly)

1. `FRED_API_KEY=... npm run refresh-data` — pulls real values into `data/fred/*.json`. The script stamps `provenance: "fred"` and `lastVerifiedAt: <today>` automatically.
2. `npm run check-data` — runs strict freshness, the three ISM reconciliations, and NBER citation verification. Must pass before commit.
3. Commit. The diff for `data/fred/*.json` will be large; that's expected. Once a year the Fed revises the whole history of INDPRO and IPMAN and may move the index base year, so every value changes. Compare year-over-year changes, not index levels, when reviewing that one.

## Reconciliation (`scripts/reconcile-ism.ts`)

Three checks per sector, all against real data. Two are automatic; only the third needs a human.

1. **Cross-source.** Every month held by both the Wayback archive and the curated/PRNewswire series must agree within ±0.5. Independent channels — an archived ISM page against an ISM press release — so agreement is evidence rather than a tautology. Widens by itself as PRNewswire coverage grows.
2. **Composite.** The subindex mean must reproduce the headline, since the headline *is* the equal-weighted mean of its components. Purely internal, needs no external source, and it is the only check that catches a subindex scraped out of the wrong sentence. Correct months land within 0.08, so the 0.5 tolerance has an order of magnitude of headroom.
3. **Spot-checks.** `data/ism-spot-checks.json` (Manufacturing) and `data/ism-services-spot-checks.json` (Services) hold headline values read by hand out of the release prose. These are the only check available for months a single source carries — most of both series.

Seed spot-checks at *acquisition-path boundaries*, not simply the latest month: a scraper regression corrupts values per URL era, so one anchor per era catches it. The eras are the legacy `ism.ws` rotating page, the `ism-report-on-business` scheme, and the renamed `ism-pmi-reports` scheme. Read the value out of the release prose rather than re-running the scraper's regex — the point is to test extraction independently, and extraction is where the failures have actually been.

## Adding a policy event

Every policy in `src/lib/content/_policies-data.ts` must satisfy `policyFrontmatterSchema`. Specifically:

- `verifiedAt: "YYYY-MM-DD"` — the date you verified every claim in this entry against its primary source.
- `sources: [...]` — at least 2 entries, all `https`, at least one with `kind: "primary"` (the schema rejects an entry without one). A primary source is a government release, the policy text itself, the original academic paper, or an authoritative archive (Federal Reserve History, NBER, UCSB Presidency Project, etc.). Secondary sources are summaries or commentary.
- `interpretations: [...]` — 2-3 readings from different `economicSchool` values. Use the economist's actual published view; if you're paraphrasing, the `summary` should still be defensible from their work.
- `ismComments: [...]` — quoted from an ISM monthly Report on Business. If a `sourceUrl` is available (post-1995 reports), include it.

When in doubt, skip the policy rather than ship an unverified one.

## Adding or updating a sector cell

Cells in `data/sectors.json` are currently all `provenance: "hand-estimate"` (see [LICENSING.md](LICENSING.md)). When ISM redistribution rights are secured, replace cells one at a time:

1. Set `provenance: "ism-licensed"` and add `sourceUrl` pointing at the ISM industry report you sourced from.
2. Bump the file's `lastVerifiedAt`.
3. The heatmap UI automatically drops the "Estimate" badge on licensed cells.

If you can't license but find a third-party study, set `provenance: "third-party"` and cite it.

## Adding an NBER recession period

The committee announces new dates on <https://www.nber.org/research/data/us-business-cycle-expansions-and-contractions> with a press release. Add the period to `data/fred/USREC.json` with the announcement URL as `sourceUrl`. `verify-nber.ts` will check the URL is reachable.

## Why this matters

Every data file carries a `provenance` label, and `npm test` fails if one is not what it should be. No synthetic data ships. Hand-curated content without a primary source will fail schema validation at load time. The point is that every number a user sees can be traced back to a citation in one click.
