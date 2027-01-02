import { describe, expect, it } from "vitest";
import { computeBlend } from "./blend";
import { recessionBacktest } from "./backtest";
import {
  getRecessions,
  getWaybackNMISubindexComposite,
  getWaybackNMISubindices,
  getWaybackSubindexComposite,
  getWaybackSubindices,
} from "@/lib/data/series";
import { ismDefaultWeights, servicesDefaultWeights } from "@/lib/data/schemas";

const subindices = getWaybackSubindices();

describe("computeBlend", () => {
  // ISM's headline is the equal-weighted mean of its components, so the
  // default weights must give back the number ISM published. 0.5 is the
  // tolerance reconcile-ism.ts uses.
  it.each([
    ["Manufacturing", subindices, ismDefaultWeights, getWaybackSubindexComposite()],
    [
      "Services",
      getWaybackNMISubindices(),
      servicesDefaultWeights,
      getWaybackNMISubindexComposite(),
    ],
  ])("ISM's default weights reproduce the %s headline", (_name, parts, weights, composite) => {
    const blend = computeBlend(parts, weights);
    expect(blend.map((o) => o.date)).toEqual(composite.observations.map((o) => o.date));
    for (const [i, o] of blend.entries()) {
      const headline = composite.observations[i]!.value;
      expect(Math.abs(o.value - headline), `${o.date} blend vs headline`).toBeLessThan(0.5);
    }
  });

  it("All-zero weights fall back to equal weighting", () => {
    const zero = computeBlend(subindices, {
      newOrders: 0,
      production: 0,
      employment: 0,
      supplierDeliveries: 0,
      inventories: 0,
    });
    const equal = computeBlend(subindices, ismDefaultWeights);
    for (const [i, o] of zero.entries()) expect(o.value).toBeCloseTo(equal[i]!.value, 4);
  });

  it("Single-index weight 1.0 matches that subindex", () => {
    const blend = computeBlend(subindices, {
      newOrders: 1,
      production: 0,
      employment: 0,
      supplierDeliveries: 0,
      inventories: 0,
    });
    expect(blend.length).toBe(subindices.newOrders.observations.length);
    for (const [i, o] of blend.entries()) {
      expect(o.value).toBeCloseTo(subindices.newOrders.observations[i]!.value, 4);
    }
  });
});

describe("recessionBacktest", () => {
  it("sets aside the 2020 recession, whose run-up is in the archive gap", () => {
    // The subindices have nothing from 2015-04 to 2020-05. Counting it as a
    // miss would charge the blend with data that does not exist.
    const blend = computeBlend(subindices, ismDefaultWeights);
    const result = recessionBacktest(blend, getRecessions().periods);
    expect(result.unevaluable.map((r) => r.peak)).toContain("2020-02-01");
    expect(result.evaluable).toBe(result.recessions - result.unevaluable.length);
  });

  it("counts a dip below 50 in the six months before a peak as a hit", () => {
    const period = (peak: string, trough: string) => ({ peak, trough, sourceUrl: "" });
    // 2000-01 → 2002-12 at 55, except where a test month says otherwise.
    const low = new Set(["2000-10-01", "2002-06-01"]);
    const blend = Array.from({ length: 36 }, (_, i) => {
      const date = new Date(Date.UTC(2000, i, 1)).toISOString().slice(0, 10);
      return { date, value: low.has(date) ? 48 : 55 };
    });
    expect(
      recessionBacktest(blend, [
        period("2001-02-01", "2001-05-01"), // 2000-10 is inside its window
        period("2001-12-01", "2002-02-01"), // nothing below 50 before it
        period("2010-01-01", "2010-06-01"), // outside the series
      ]),
    ).toEqual({
      hits: 1,
      recessions: 2,
      evaluable: 2,
      hitRate: 0.5,
      unevaluable: [],
      falsePositiveCount: 1, // 2002-06
    });
  });
});
