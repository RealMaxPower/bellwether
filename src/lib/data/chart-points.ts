import type { MonthlyObservation } from "./schemas";

/** All a chart needs from an observation: the month and the value. */
export interface ChartPoint {
  date: string;
  value: number;
}

/**
 * Cut observations down to what a client-side chart draws.
 *
 * Whatever a server component passes to a client component is serialized into
 * the page, so every field on every row is paid for in bytes. A merged PMI row
 * carries its citation URL, and a computed year-over-year value carries
 * fifteen digits; a chart uses neither. Passing whole series made each Fed
 * Chair page ship 119 KB of data and the home page 184 KB.
 *
 * `decimals` should be the precision the chart's tooltip shows. Rounding to
 * exactly that precision keeps the tooltip text unchanged (rounding to one
 * more digit would not: 1.2462 → 1.25 → "1.3"), and moves the line by less
 * than a third of a pixel. Leave it out for series already stored rounded.
 */
export function toChartPoints(
  observations: readonly MonthlyObservation[],
  decimals?: number,
): ChartPoint[] {
  return observations.map((o) => ({
    date: o.date,
    // `+ 0` turns a rounded -0 into 0, so a tooltip never reads "-0.0".
    value: decimals === undefined ? o.value : Number(o.value.toFixed(decimals)) + 0,
  }));
}
