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
