import { describe, expect, it } from "vitest";
import {
  getCuratedNMI,
  getCuratedPMI,
  getHistoricalPMI,
  getMergedNMI,
  getMergedPMI,
  getRecessions,
  getWaybackNMI,
  getWaybackNMISubindexComposite,
  getWaybackNMISubindices,
  getWaybackPMI,
  getWaybackSubindexComposite,
  getWaybackSubindices,
  mergeByPrecedence,
} from "./series";
import type { CuratedObservation, MonthlyObservation } from "./schemas";

const dates = (observations: readonly MonthlyObservation[]) => observations.map((o) => o.date);

describe("merged PMI", () => {
  const { observations } = getMergedPMI();

  it("has every month from January 1948 on, once and in order", () => {
    expect(observations[0]!.date).toBe("1948-01-01");
    const expected = observations.map((_, i) =>
      new Date(Date.UTC(1948, i, 1)).toISOString().slice(0, 10),
    );
    expect(dates(observations)).toEqual(expected);
  });

  it("stays within plausible bounds", () => {
    for (const o of observations) {
      expect(o.value).toBeGreaterThan(20);
      expect(o.value).toBeLessThan(80);
    }
  });
});

describe("mergeByPrecedence", () => {
  const row = (date: string, value: number, source: string): CuratedObservation => ({
    date,
    value,
    sourceUrl: `https://${source}.test/`,
  });

  it("lets the later source win a shared month, citation included", () => {
    const merged = mergeByPrecedence(
      [row("2020-01-01", 1, "mirror"), row("2020-02-01", 1, "mirror"), row("2020-03-01", 1, "mirror")],
      [row("2020-02-01", 2, "wayback"), row("2020-03-01", 2, "wayback")],
      [row("2020-03-01", 3, "curated")],
    );
    expect(merged).toEqual([
      row("2020-01-01", 1, "mirror"),
      row("2020-02-01", 2, "wayback"),
      row("2020-03-01", 3, "curated"),
    ]);
  });

  it("sorts months that only a later source has into place", () => {
    const merged = mergeByPrecedence([row("2020-03-01", 1, "a")], [row("2020-01-01", 2, "b")]);
    expect(dates(merged)).toEqual(["2020-01-01", "2020-03-01"]);
  });
});

/**
 * The precedence reconcile-ism.ts and data/README.md describe: curated over
 * Wayback over the historical mirror. Checked on the shipped files, so it
 * fails if the arguments are ever passed in the wrong order.
 */
describe.each([
  ["PMI", getMergedPMI(), [getCuratedPMI(), getWaybackPMI(), getHistoricalPMI()]],
  ["NMI", getMergedNMI(), [getCuratedNMI(), getWaybackNMI()]],
])("source precedence — %s", (_name, merged, mostTrustedFirst) => {
  it("publishes each month from the most trusted source that has it", () => {
    const sources = mostTrustedFirst.map((s) => new Map(s.observations.map((o) => [o.date, o])));
    for (const o of merged.observations) {
      expect(o).toEqual(sources.find((s) => s.has(o.date))!.get(o.date));
    }
  });

  it("leaves no source's months out", () => {
    const published = new Set(dates(merged.observations));
    for (const s of mostTrustedFirst) {
      expect(dates(s.observations).filter((d) => !published.has(d))).toEqual([]);
    }
  });
});

describe("curated values override the mirror where the two differ", () => {
  // March 2009 is the month that shows it: the mirror carries a later
  // seasonal-adjustment vintage than the release the curated row cites.
  it("publishes the curated value", () => {
    const at = (s: { observations: CuratedObservation[] }) =>
      s.observations.find((o) => o.date === "2009-03-01")!.value;
    expect(at(getHistoricalPMI())).not.toBe(at(getCuratedPMI()));
    expect(at(getMergedPMI())).toBe(at(getCuratedPMI()));
  });
});

describe("subindices", () => {
  it.each([
    ["Manufacturing", getWaybackSubindices(), getWaybackSubindexComposite()],
    ["Services", getWaybackNMISubindices(), getWaybackNMISubindexComposite()],
  ])("%s components cover exactly the months their composite does", (_name, parts, composite) => {
    for (const series of Object.values(parts)) {
      expect(dates(series.observations)).toEqual(dates(composite.observations));
    }
  });
});

describe("recessions", () => {
  it("are sorted, and each ends after it begins", () => {
    const { periods } = getRecessions();
    expect(periods.length).toBeGreaterThan(0);
    for (const [i, r] of periods.entries()) {
      expect(r.peak < r.trough).toBe(true);
      if (i > 0) expect(periods[i - 1]!.trough < r.peak).toBe(true);
    }
  });
});
