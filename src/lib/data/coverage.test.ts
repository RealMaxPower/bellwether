import { describe, expect, it } from "vitest";
import { coverage, formatSpan } from "./coverage";
import { getWaybackNMISubindexComposite, getWaybackSubindexComposite } from "./series";

const obs = (...dates: string[]) => dates.map((date) => ({ date: `${date}-01`, value: 50 }));

describe("coverage", () => {
  it("reports one run and no gaps for a continuous series", () => {
    expect(coverage(obs("2020-11", "2020-12", "2021-01"))).toEqual({
      runs: [{ from: "2020-11", to: "2021-01" }],
      gaps: [],
    });
  });

  it("splits at a gap and names its first and last missing month", () => {
    expect(coverage(obs("2014-09", "2014-10", "2020-06", "2020-07"))).toEqual({
      runs: [
        { from: "2014-09", to: "2014-10" },
        { from: "2020-06", to: "2020-07" },
      ],
      gaps: [{ from: "2014-11", to: "2020-05" }],
    });
  });

  it("treats one or two missing months as a hole, not a gap", () => {
    // Same threshold the charts use to decide whether to join two points.
    expect(coverage(obs("2021-01", "2021-04")).gaps).toEqual([]);
    expect(coverage(obs("2021-01", "2021-05")).gaps).toEqual([{ from: "2021-02", to: "2021-04" }]);
  });

  it("returns nothing for an empty series", () => {
    expect(coverage([])).toEqual({ runs: [], gaps: [] });
  });

  it("formats a span", () => {
    expect(formatSpan({ from: "2015-04", to: "2020-05" })).toBe("2015-04 → 2020-05");
  });
});

describe("coverage of the shipped subindex data", () => {
  // /decompose states that neither recent recession can be scored. That is a
  // claim about this data: if a backfill ever closes the gap, this fails and
  // the page copy needs revisiting.
  it.each([
    ["Manufacturing", getWaybackSubindexComposite],
    ["Services", getWaybackNMISubindexComposite],
  ])("%s has no reading from Aug 2019 to Apr 2020", (_name, get) => {
    const { gaps } = coverage(get().observations);
    expect(gaps.some((g) => g.from <= "2019-08" && g.to >= "2020-04")).toBe(true);
  });
});
