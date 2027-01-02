import { describe, expect, it } from "vitest";
import { EMPTY_CONTRACTION_MIN_HEADLINE } from "../../../scripts/lib/industry-lists";
import {
  getCuratedNMI,
  getCuratedPMI,
  getFedFunds,
  getHistoricalPMI,
  getINDPRO,
  getIPMAN,
  getMergedNMI,
  getMergedPMI,
  getRecessions,
  getWaybackNMI,
  getWaybackNMISubindices,
  getWaybackPMI,
  getWaybackSubindices,
} from "./series";
import industryMonthlyRaw from "../../../data/industry-monthly-wayback.json";
import servicesIndustryMonthlyRaw from "../../../data/services-industry-monthly-wayback.json";

/**
 * Freshness + provenance checks. Two tiers:
 *   - Always-on: checks on the data itself. All subindices share the same
 *     latest month, industry lists parse, every series says where it came from
 *     and none of them is synthetic.
 *   - Strict (STRICT_DATA_CHECKS=1): age checks (`itWhenStrict`), which
 *     compare the data to today's date. They can start failing with no code
 *     change, so they stay out of `npm test`: in December 2026 one failed data
 *     refresh turned every open PR red, security fixes included. They run
 *     daily in data-age.yml and before each refresh PR in data-refresh.yml.
 */

const STRICT = process.env.STRICT_DATA_CHECKS === "1";
const MAX_AGE_DAYS = 75;

/**
 * Industrial production runs a month behind the PMI: the Fed publishes a month
 * in the middle of the next one, so the refresh on the 5th finds the month
 * before last. Just before the next refresh that observation is 96 days old
 * with nothing wrong. Nine days of slack, the same as MAX_AGE_DAYS leaves the
 * PMI, and one missed refresh still trips it.
 */
const G17_MAX_AGE_DAYS = 105;

/** For any test that reads the clock. See the header for why. */
const itWhenStrict = it.skipIf(!STRICT);

function daysSince(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
}

describe("data freshness — Manufacturing", () => {
  itWhenStrict(`merged PMI's latest observation is younger than ${MAX_AGE_DAYS} days`, () => {
    // The homepage and worked-example render getMergedPMI(), which folds in
    // the Wayback archive and the hand-curated CSV.
    const pmi = getMergedPMI();
    const last = pmi.observations.at(-1);
    expect(last).toBeDefined();
    expect(daysSince(last!.date)).toBeLessThan(MAX_AGE_DAYS);
  });

  it("all five Wayback subindices end on the same month as Wayback PMI", () => {
    // /decompose renders the Wayback subindex composite alongside the Wayback
    // headline, so the invariant is internal consistency within the Wayback
    // bundle (not freshness vs the merged series, which can run ahead via
    // PRNewswire-imported headline-only rows).
    const pmiLast = getWaybackPMI().observations.at(-1)!.date;
    const subs = getWaybackSubindices();
    for (const [name, series] of Object.entries(subs)) {
      const subLast = series.observations.at(-1)!.date;
      expect(subLast, `Wayback subindex ${name} latest date`).toBe(pmiLast);
    }
  });

  it("FEDFUNDS ends within one month of merged PMI's latest observation", () => {
    const pmiLast = new Date(getMergedPMI().observations.at(-1)!.date).getTime();
    const ffLast = new Date(getFedFunds().observations.at(-1)!.date).getTime();
    const diffDays = Math.abs(pmiLast - ffLast) / (1000 * 60 * 60 * 24);
    expect(diffDays).toBeLessThanOrEqual(35);
  });

  itWhenStrict.each([
    ["INDPRO", getINDPRO],
    ["IPMAN", getIPMAN],
  ])(`%s's latest observation is younger than ${G17_MAX_AGE_DAYS} days`, (_name, get) => {
    // The series the home page is built on.
    const last = get().observations.at(-1);
    expect(last).toBeDefined();
    expect(daysSince(last!.date)).toBeLessThan(G17_MAX_AGE_DAYS);
  });

  itWhenStrict("every refreshed series's lastVerifiedAt is within MAX_AGE_DAYS", () => {
    // Only series that something in the refresh pipeline actually rewrites
    // belong here; on any other, this fails by construction 75 days after the
    // last hand-edit.
    const series = [
      ["INDPRO", getINDPRO()],
      ["IPMAN", getIPMAN()],
      ["FEDFUNDS", getFedFunds()],
      ["Wayback PMI", getWaybackPMI()],
      ...Object.entries(getWaybackSubindices()),
    ] as const;
    for (const [name, s] of series) {
      expect(daysSince(s.lastVerifiedAt), `${name} lastVerifiedAt`).toBeLessThan(MAX_AGE_DAYS);
    }
    expect(daysSince(getRecessions().lastVerifiedAt), "USREC lastVerifiedAt").toBeLessThan(
      365 * 2,
    );
  });

  it("recession periods all carry an NBER sourceUrl", () => {
    for (const period of getRecessions().periods) {
      expect(period.sourceUrl, `${period.peak} period sourceUrl`).toMatch(/^https?:\/\//);
    }
  });

});

const NMI_MAX_AGE_DAYS = 365;

describe("data freshness — Services / NMI", () => {
  itWhenStrict(`merged NMI's latest observation is younger than ${MAX_AGE_DAYS} days`, () => {
    // The homepage and /pmi-explained render getMergedNMI(), the Services
    // mirror of getMergedPMI() — Wayback overwritten by hand-curated rows,
    // which scripts/import-prnewswire-ism.ts keeps current. This is the
    // user-facing freshness gate for Services; the Wayback-only check below
    // is a separate signal about the archive channel itself.
    const nmi = getMergedNMI();
    const last = nmi.observations.at(-1);
    expect(last).toBeDefined();
    expect(daysSince(last!.date)).toBeLessThan(MAX_AGE_DAYS);
  });

  itWhenStrict(`Wayback NMI's latest observation is younger than ${NMI_MAX_AGE_DAYS} days`, () => {
    // Wayback captures of the ISM Services ROB pages lag live by 6-9 months,
    // so a year is the meaningful upper bound. Failures here mean either the
    // scraper hasn't been re-run in too long or Wayback isn't archiving the
    // page anymore — check lastVerifiedAt to tell those apart: recent
    // lastVerifiedAt + old observation means the scraper ran and found
    // nothing, i.e. the archive channel itself has gone quiet.
    const nmi = getWaybackNMI();
    const last = nmi.observations.at(-1);
    expect(last).toBeDefined();
    expect(daysSince(last!.date)).toBeLessThan(NMI_MAX_AGE_DAYS);
  });

  it("all four headline subindices end on the same month as NMI headline", () => {
    const nmiLast = getWaybackNMI().observations.at(-1)!.date;
    const subs = getWaybackNMISubindices();
    for (const [name, series] of Object.entries(subs)) {
      const subLast = series.observations.at(-1)!.date;
      expect(subLast, `NMI subindex ${name} latest date`).toBe(nmiLast);
    }
  });

  itWhenStrict("every NMI series's lastVerifiedAt is within 365 days", () => {
    expect(daysSince(getWaybackNMI().lastVerifiedAt), "NMI Wayback lastVerifiedAt").toBeLessThan(
      365,
    );
    for (const [name, s] of Object.entries(getWaybackNMISubindices())) {
      expect(
        daysSince(s.lastVerifiedAt),
        `NMI subindex ${name} lastVerifiedAt`,
      ).toBeLessThan(365);
    }
  });
});

/**
 * The per-industry Wayback files behind /heatmap. Until 2026-09 nothing
 * asserted on them at all, and they rotted twice over without a single test
 * going red: once when ISM's URL rename froze both files at 2025-07, and
 * once when ISM reworded its contraction sentence and the Services file
 * stopped parsing contraction entirely from 2022-03 on.
 *
 * The second failure is the dangerous one. loadSectors() scores each cell by
 * growth *share* — g/(g+c) — so an empty contraction list does not blank the
 * panel, it pins every cell toward +100. A reader sees a confident number
 * with no way to tell it apart from a real boom. Freshness alone would not
 * have caught it: the file was current, its rows were simply half-parsed.
 */
const INDUSTRY_MAX_AGE_DAYS = 365;

describe("industry-level Wayback files behind /heatmap", () => {
  const files = [
    ["Manufacturing", industryMonthlyRaw],
    ["Services", servicesIndustryMonthlyRaw],
  ] as const;

  itWhenStrict.each(files)(
    `%s industry file's latest observation is younger than ${INDUSTRY_MAX_AGE_DAYS} days`,
    (_name, file) => {
      const last = file.observations.at(-1);
      expect(last).toBeDefined();
      expect(daysSince(last!.date)).toBeLessThan(INDUSTRY_MAX_AGE_DAYS);
    },
  );

  it.each(files)(
    "%s industry file records contraction somewhere in its most recent 12 months",
    (_name, file) => {
      // Not "every month has a contracting industry" — a strong month can
      // genuinely have none. But a year with zero contraction anywhere across
      // 18 industries is a parser regression, not an economy. Both real
      // regressions produced exactly this signature.
      const recent = file.observations.slice(-12);
      const withContraction = recent.filter((o) => o.contracting.length > 0);
      expect(
        withContraction.length,
        `no contracting industries in any of the last ${recent.length} months — ` +
          `check extractOverallLists() in scripts/lib/industry-lists.ts ` +
          `against a current ISM page`,
      ).toBeGreaterThan(0);
    },
  );

  it.each([
    ["Manufacturing", industryMonthlyRaw, getWaybackPMI()],
    ["Services", servicesIndustryMonthlyRaw, getWaybackNMI()],
  ])("%s lists no contracting industry only in a strong month", (_name, file, headline) => {
    // The check above needs a year of empty lists before it fires, and the
    // importers' own needs three months in one run. This one catches a single
    // month, which is what the monthly refresh adds.
    const pmi = new Map(headline.observations.map((o) => [o.date, o.value]));
    for (const o of file.observations.filter((o) => o.contracting.length === 0)) {
      expect(
        pmi.get(o.date),
        `${o.date} has no contracting industries at a headline below ` +
          `${EMPTY_CONTRACTION_MIN_HEADLINE}. Read the page at ${o.sourceUrl}: either ISM has ` +
          `reworded the sentence (fix scripts/lib/industry-lists.ts, then --rebuild-from) or the ` +
          `month is real and the threshold is too high`,
      ).toBeGreaterThanOrEqual(EMPTY_CONTRACTION_MIN_HEADLINE);
    }
  });

  it.each(files)("%s industry file never lists one industry as both", (_name, file) => {
    // An industry cannot grow and contract in the same month. When this
    // fired it meant a contraction pattern had matched a *subindex*
    // sentence and appended its industries on top of the real overall list,
    // which also inflated the row past the 18 that exist.
    for (const o of file.observations) {
      const both = o.growing.filter((i) => o.contracting.includes(i));
      expect(both, `${o.date} lists ${both.join(", ")} as both growing and contracting`).toEqual(
        [],
      );
      expect(
        o.growing.length + o.contracting.length,
        `${o.date} classifies more industries than exist`,
      ).toBeLessThanOrEqual(file.industries.length);
    }
  });

  it.each(files)("%s industry file classifies every month it holds", (_name, file) => {
    // A row with neither list is a silent fetch/parse failure that still
    // counted toward "we have data for that month".
    for (const o of file.observations) {
      expect(
        o.growing.length + o.contracting.length,
        `${o.date} has empty growing AND contracting lists`,
      ).toBeGreaterThan(0);
    }
  });
});

describe("provenance", () => {
  // Every file says how it got here, and /about-the-data repeats it. The exact
  // label matters: a placeholder marked "synthetic" is the case that once
  // shipped, but a wrong label is just as misleading.
  it.each([
    ["INDPRO", "fred", [getINDPRO()]],
    ["IPMAN", "fred", [getIPMAN()]],
    ["FEDFUNDS", "fred", [getFedFunds()]],
    ["USREC", "nber", [getRecessions()]],
    ["historical PMI", "third-party-mirror", [getHistoricalPMI()]],
    ["curated PMI and NMI", "hand-curated", [getCuratedPMI(), getCuratedNMI()]],
    ["Wayback PMI and NMI", "wayback-archive", [getWaybackPMI(), getWaybackNMI()]],
    ["Wayback PMI subindices", "wayback-archive", Object.values(getWaybackSubindices())],
    ["Wayback NMI subindices", "wayback-archive", Object.values(getWaybackNMISubindices())],
    ["industry lists", "wayback-archive", [industryMonthlyRaw, servicesIndustryMonthlyRaw]],
  ])("%s: %s", (_name, expected, files) => {
    for (const file of files) expect(file.provenance, file.title).toBe(expected);
  });
});
