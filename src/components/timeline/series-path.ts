import { monthsBetween } from "@/lib/utils";

/**
 * SVG path strings for chart series.
 *
 * The charts are in the server-rendered page, so their `d` attributes are
 * bytes every visitor downloads. Coordinates are rounded to a tenth of a
 * viewBox unit, which is well under a device pixel at any size these charts
 * are shown.
 */

export type XY = readonly [x: number, y: number];

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * The charts stop joining two observations once they are more than this many
 * months apart, so a line is never drawn across the years missing from the
 * Wayback archive. `coverage()` in lib/data uses the same threshold for the
 * gaps the pages name in text.
 */
export const MAX_GAP_MONTHS = 3;

/**
 * Split a series into runs wherever consecutive points are more than
 * `maxGapMonths` apart; leave `maxGapMonths` undefined to never split. `isoOf`
 * returns a point's YYYY-MM-01 date. Months are counted from that string, not
 * from a Date, so the result is the same in every time zone.
 */
export function splitAtGaps<T>(
  points: readonly T[],
  isoOf: (point: T) => string,
  maxGapMonths: number | undefined,
): T[][] {
  const runs: T[][] = [];
  let prev: T | undefined;
  for (const point of points) {
    const run = runs[runs.length - 1];
    const isGap =
      prev !== undefined &&
      maxGapMonths !== undefined &&
      monthsBetween(isoOf(prev), isoOf(point)) > maxGapMonths;
    if (!run || isGap) runs.push([point]);
    else run.push(point);
    prev = point;
  }
  return runs;
}

/** Straight segments through the points: "M48,283.2L49.2,289.2…". */
export function polylinePath(points: readonly XY[]): string {
  let d = "";
  for (let i = 0; i < points.length; i += 1) {
    const [x, y] = points[i]!;
    d += `${i === 0 ? "M" : "L"}${round(x)},${round(y)}`;
  }
  return d;
}

/**
 * Round every coordinate in a path string to a tenth. For paths a library
 * built: d3 writes three decimals, and a smoothed curve has six numbers a
 * point, so the extra digits add up to about a third of the path.
 */
export function roundPathNumbers(path: string): string {
  return path.replace(/-?\d+\.\d+/g, (n) => String(round(Number(n))));
}

/**
 * Close a line down to a flat baseline, giving the outline of a filled area.
 * The way back along the baseline is two corners, not a point per month.
 */
export function closeToBaseline(
  linePath: string,
  firstX: number,
  lastX: number,
  baseline: number,
): string {
  if (!linePath) return "";
  return `${linePath}L${round(lastX)},${round(baseline)}L${round(firstX)},${round(baseline)}Z`;
}
