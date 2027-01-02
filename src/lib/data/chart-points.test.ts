import { describe, expect, it } from "vitest";
import { toChartPoints } from "./chart-points";
import { getINDPROYoY, getMergedPMI } from "./series";

describe("toChartPoints", () => {
  it("keeps only the month and the value", () => {
    const rows = [{ date: "2020-01-01", value: 50.9, sourceUrl: "https://example.org/a" }];
    expect(toChartPoints(rows)).toEqual([{ date: "2020-01-01", value: 50.9 }]);
  });

  it("leaves values alone when no precision is given", () => {
    expect(toChartPoints([{ date: "2020-01-01", value: 1.23456789 }])[0]!.value).toBe(1.23456789);
  });

  it("rounds to the precision asked for", () => {
    const [a, b] = toChartPoints(
      [
        { date: "2020-01-01", value: 1.2462 },
        { date: "2020-02-01", value: -3.96 },
      ],
      1,
    );
    expect(a!.value).toBe(1.2);
    expect(b!.value).toBe(-4);
  });

  it("never produces a negative zero", () => {
    const [p] = toChartPoints([{ date: "2020-01-01", value: -0.04 }], 1);
    expect(Object.is(p!.value, -0)).toBe(false);
    expect(p!.value.toFixed(1)).toBe("0.0");
  });

  it("does not change what the home chart's tooltip shows", () => {
    // The tooltip prints one decimal. Rounding the data to one decimal first
    // must give the same text for every month, bar "-0.0" becoming "0.0".
    const original = getINDPROYoY().observations;
    const points = toChartPoints(original, 1);
    expect(points).toHaveLength(original.length);
    const changed = original.filter((o, i) => {
      const before = o.value.toFixed(1).replace(/^-0\.0$/, "0.0");
      return points[i]!.value.toFixed(1) !== before;
    });
    expect(changed).toEqual([]);
  });

  it("does not move any merged PMI reading", () => {
    const original = getMergedPMI().observations;
    const points = toChartPoints(original);
    expect(points.map((p) => p.value)).toEqual(original.map((o) => o.value));
    expect(Object.keys(points[0]!)).toEqual(["date", "value"]);
  });
});
