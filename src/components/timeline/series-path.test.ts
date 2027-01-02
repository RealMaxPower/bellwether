import { describe, expect, it } from "vitest";
import {
  closeToBaseline,
  MAX_GAP_MONTHS,
  polylinePath,
  roundPathNumbers,
  splitAtGaps,
} from "./series-path";

describe("splitAtGaps", () => {
  const split = (dates: string[], maxGapMonths: number | undefined) =>
    splitAtGaps(dates, (d) => `${d}-01`, maxGapMonths);

  it("keeps a continuous series in one run", () => {
    expect(split(["2014-11", "2014-12", "2015-01"], MAX_GAP_MONTHS)).toEqual([
      ["2014-11", "2014-12", "2015-01"],
    ]);
  });

  it("splits only when the points are more than the limit apart", () => {
    expect(split(["2015-01", "2015-04"], 3)).toEqual([["2015-01", "2015-04"]]);
    expect(split(["2015-01", "2015-05"], 3)).toEqual([["2015-01"], ["2015-05"]]);
  });

  it("starts a run at each gap", () => {
    expect(split(["2015-02", "2015-03", "2020-06", "2020-07", "2026-01"], 3)).toEqual([
      ["2015-02", "2015-03"],
      ["2020-06", "2020-07"],
      ["2026-01"],
    ]);
  });

  it("never splits without a limit", () => {
    expect(split(["2015-03", "2020-06"], undefined)).toEqual([["2015-03", "2020-06"]]);
  });

  it("has no runs for no points", () => {
    expect(split([], 3)).toEqual([]);
    expect(split([], undefined)).toEqual([]);
  });
});

describe("polylinePath", () => {
  it("is empty for no points", () => {
    expect(polylinePath([])).toBe("");
  });

  it("moves to the first point and draws lines to the rest", () => {
    expect(
      polylinePath([
        [48, 283],
        [49.2, 289.2],
        [50, 290],
      ]),
    ).toBe("M48,283L49.2,289.2L50,290");
  });

  it("rounds to a tenth and drops trailing zeros", () => {
    expect(
      polylinePath([
        [48.04, 283.151],
        [49.96, 0.049],
      ]),
    ).toBe("M48,283.2L50,0");
  });
});

describe("roundPathNumbers", () => {
  it("rounds each coordinate of a curve to a tenth", () => {
    expect(roundPathNumbers("M48,283.151C48.41,285.27,48.82,287.394,49.236,289.2")).toBe(
      "M48,283.2C48.4,285.3,48.8,287.4,49.2,289.2",
    );
  });

  it("keeps integers, signs and commands as they are", () => {
    expect(roundPathNumbers("M-3.04,10L20,-0.96Z")).toBe("M-3,10L20,-1Z");
  });
});

describe("closeToBaseline", () => {
  it("returns to the start along the baseline in two corners", () => {
    const line = polylinePath([
      [10, 5],
      [20, 7],
      [30, 6],
    ]);
    expect(closeToBaseline(line, 10, 30, 50)).toBe("M10,5L20,7L30,6L30,50L10,50Z");
  });

  it("stays empty when there is no line", () => {
    expect(closeToBaseline("", 10, 30, 50)).toBe("");
  });
});
