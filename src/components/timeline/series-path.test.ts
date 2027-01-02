import { describe, expect, it } from "vitest";
import { closeToBaseline, polylinePath, roundPathNumbers } from "./series-path";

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
