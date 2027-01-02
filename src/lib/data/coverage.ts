import type { MonthlyObservation } from "@/lib/data/schemas";

/** A span of months, inclusive, as "YYYY-MM". */
export interface MonthSpan {
  from: string;
  to: string;
}

/**
 * Runs shorter than this many missing months are treated as a hole inside a
 * run, not a gap. Three matches the point at which the charts stop drawing a
 * line between two observations.
 */
const MIN_GAP_MONTHS = 3;

function monthIndex(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return y! * 12 + (m! - 1);
}

function fromMonthIndex(i: number): string {
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/**
 * The stretches a monthly series actually covers, and the gaps between them.
 *
 * Pages used to state these ranges as literal text, separately for each
 * report. The text went stale as the archive grew, and the Manufacturing
 * wording was shown on the Services view. Deriving both from the observations
 * keeps the page and the data in step.
 *
 * `observations` must be sorted by date, as every series in this repo is.
 */
export function coverage(observations: readonly MonthlyObservation[]): {
  runs: MonthSpan[];
  gaps: MonthSpan[];
} {
  const runs: MonthSpan[] = [];
  const gaps: MonthSpan[] = [];
  let start: number | null = null;
  let prev: number | null = null;
  for (const o of observations) {
    const i = monthIndex(o.date);
    if (start === null || prev === null) {
      start = i;
    } else if (i - prev - 1 >= MIN_GAP_MONTHS) {
      runs.push({ from: fromMonthIndex(start), to: fromMonthIndex(prev) });
      gaps.push({ from: fromMonthIndex(prev + 1), to: fromMonthIndex(i - 1) });
      start = i;
    }
    prev = i;
  }
  if (start !== null && prev !== null) {
    runs.push({ from: fromMonthIndex(start), to: fromMonthIndex(prev) });
  }
  return { runs, gaps };
}

/** "2014-09 → 2015-03" */
export function formatSpan(span: MonthSpan): string {
  return `${span.from} → ${span.to}`;
}
