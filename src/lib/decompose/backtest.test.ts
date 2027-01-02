import { describe, expect, it } from "vitest";
import type { MonthlyObservation, RecessionPeriod } from "@/lib/data/schemas";
import { recessionBacktest } from "./backtest";

/** Consecutive monthly readings starting at `from` ("2000-01"). */
function monthly(from: string, values: readonly number[]): MonthlyObservation[] {
  const [year, month] = from.split("-").map(Number);
  return values.map((value, i) => {
    const index = year! * 12 + (month! - 1) + i;
    const date = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
    return { date, value };
  });
}

/** Two years of 55 from January 2000, with some months overridden. */
function expansion(overrides: Record<string, number> = {}): MonthlyObservation[] {
  return monthly("2000-01", Array<number>(24).fill(55)).map((o) => ({
    ...o,
    value: overrides[o.date.slice(0, 7)] ?? o.value,
  }));
}

const recession = (peak: string, trough: string): RecessionPeriod => ({
  peak: `${peak}-01`,
  trough: `${trough}-01`,
  sourceUrl: "https://example.com/",
});

// The six months before this peak are 2000-08 to 2001-01, across a year end.
const r2001 = recession("2001-02", "2001-06");

describe("recessionBacktest", () => {
  it("counts a dip below 50 in the six months before the peak as a hit", () => {
    const result = recessionBacktest(expansion({ "2000-11": 49.9 }), [r2001]);
    expect(result).toEqual({
      hits: 1,
      recessions: 1,
      evaluable: 1,
      hitRate: 1,
      unevaluable: [],
      falsePositiveCount: 0,
    });
  });

  it("counts a recession the blend never warned of as a miss", () => {
    const result = recessionBacktest(expansion(), [r2001]);
    expect(result).toMatchObject({ hits: 0, evaluable: 1, hitRate: 0, falsePositiveCount: 0 });
  });

  it("does not treat a reading of exactly 50 as a dip", () => {
    expect(recessionBacktest(expansion({ "2000-11": 50 }), [r2001]).hits).toBe(0);
  });

  it.each([
    ["the first month of the window", "2000-08", 1, 0],
    ["the last month of the window", "2001-01", 1, 0],
    ["the month before the window opens", "2000-07", 0, 1],
    // Too late to be a warning, but the recession has begun, so not a false alarm.
    ["the peak month itself", "2001-02", 0, 0],
  ])("handles a dip in %s", (_, month, hits, falsePositiveCount) => {
    expect(recessionBacktest(expansion({ [month]: 45 }), [r2001])).toMatchObject({
      hits,
      falsePositiveCount,
    });
  });

  it("counts every below-50 month outside a window or a recession as a false positive", () => {
    const blend = expansion({
      "2000-02": 48, // false positive
      "2000-03": 48, // false positive
      "2000-09": 48, // in the window
      "2001-06": 48, // the trough month, still in the recession
      "2001-07": 48, // false positive: the recession is over
    });
    expect(recessionBacktest(blend, [r2001])).toMatchObject({ hits: 1, falsePositiveCount: 3 });
  });

  it("ignores recessions that begin outside the series", () => {
    const before = recession("1999-06", "2000-03");
    const after = recession("2007-12", "2009-06");
    const result = recessionBacktest(expansion({ "2000-02": 45 }), [before, r2001, after]);
    expect(result).toMatchObject({ recessions: 1, evaluable: 1, unevaluable: [] });
    // February 2000 is inside the earlier recession, so it is not a false alarm.
    expect(result.falsePositiveCount).toBe(0);
  });

  it("names a recession it has no readings for, and leaves it out of the hit rate", () => {
    // The shape of the Wayback archive: a run, years missing, then another run.
    const blend = [
      ...monthly("2014-09", [56, 55, 54, 53]),
      ...monthly("2020-06", [52, 54, 55, 56]),
    ];
    const covid = recession("2020-02", "2020-04");
    expect(recessionBacktest(blend, [covid])).toEqual({
      hits: 0,
      recessions: 1,
      evaluable: 0,
      hitRate: 0,
      unevaluable: [covid],
      falsePositiveCount: 0,
    });
  });

  it("scores a recession when only part of the window has readings", () => {
    const blend = expansion({ "2001-01": 47 }).filter(
      (o) => o.date < "2000-08-01" || o.date >= "2001-01-01",
    );
    expect(recessionBacktest(blend, [r2001])).toMatchObject({ hits: 1, evaluable: 1 });
  });

  it("divides hits by the recessions it could score", () => {
    const blend = monthly("2000-01", Array<number>(60).fill(55)).map((o) =>
      o.date === "2001-01-01" ? { ...o, value: 45 } : o,
    );
    const result = recessionBacktest(blend, [r2001, recession("2003-03", "2003-09")]);
    expect(result).toMatchObject({ hits: 1, recessions: 2, evaluable: 2, hitRate: 0.5 });
  });

  it("finds nothing to score in an empty blend", () => {
    expect(recessionBacktest([], [r2001])).toEqual({
      hits: 0,
      recessions: 0,
      evaluable: 0,
      hitRate: 0,
      unevaluable: [],
      falsePositiveCount: 0,
    });
  });
});
