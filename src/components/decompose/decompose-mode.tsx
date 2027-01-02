"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { MAX_GAP_MONTHS, polylinePath, splitAtGaps } from "@/components/timeline/series-path";
import { useHydrated } from "@/components/use-hydrated";
import {
  type MonthlySeries,
  type RecessionPeriod,
} from "@/lib/data/schemas";
import { coverage, formatSpan } from "@/lib/data/coverage";
import { computeBlend, type Preset, type Weights } from "@/lib/decompose/blend";
import { recessionBacktest } from "@/lib/decompose/backtest";
import { formatMonth } from "@/lib/utils";

export interface DecomposeModeProps {
  pmi: MonthlySeries;
  subindices: Record<string, MonthlySeries>;
  recessions: readonly RecessionPeriod[];
  /** Order of subindex names — drives the slider rendering order. */
  names: readonly string[];
  /** Display labels for each subindex name. */
  labels: Record<string, string>;
  /** Reset target — typically the ISM equal-weighted default. */
  defaultWeights: Weights;
  /** Preset buttons shown next to "Reset to ISM". */
  presets: readonly Preset[];
  /** localStorage key — needs to differ between report types so toggling
   * between Mfg and Services doesn't clobber custom blends. */
  storageKey: string;
  /** Headline series label for the chart legend ("ISM PMI", "ISM Services PMI"). */
  reportHeadlineLabel: string;
}

/** The blend saved by an earlier visit, or null if there is none to restore. */
function readSavedWeights(storageKey: string, defaultWeights: Weights): Weights | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const merged: Weights = { ...defaultWeights };
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) merged[k] = v;
    }
    return merged;
  } catch {
    return null; // corrupt entry, or storage blocked by the browser
  }
}

export function DecomposeMode({
  pmi,
  subindices,
  recessions,
  names,
  labels,
  defaultWeights,
  presets,
  storageKey,
  reportHeadlineLabel,
}: DecomposeModeProps) {
  // What the visitor has set on this visit wins, then the blend saved by an
  // earlier one, then the defaults. Saved weights are only read once hydrated,
  // so the first client render matches the server's (no hydration mismatch).
  //
  // The page keys this component by report, so switching report mounts a new
  // instance. An effect used to reset the state instead, and for one render
  // the save effect below wrote the previous report's weights under the new
  // report's storage key.
  const hydrated = useHydrated();
  const [edited, setEdited] = React.useState<Weights | null>(null);
  const saved = React.useMemo(
    () => (hydrated ? readSavedWeights(storageKey, defaultWeights) : null),
    [hydrated, storageKey, defaultWeights],
  );
  const weights = edited ?? saved ?? defaultWeights;

  React.useEffect(() => {
    if (!edited) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(edited));
    } catch {
      // storage full or blocked: the blend still works, it just isn't kept
    }
  }, [edited, storageKey]);

  const blend = React.useMemo(() => computeBlend(subindices, weights), [subindices, weights]);
  const backtest = React.useMemo(() => recessionBacktest(blend, recessions), [blend, recessions]);
  const ismBacktest = React.useMemo(
    () => recessionBacktest(computeBlend(subindices, defaultWeights), recessions),
    [subindices, recessions, defaultWeights],
  );

  const gaps = React.useMemo(() => coverage(blend).gaps, [blend]);

  const totalRaw = names.reduce((a, n) => a + (weights[n] ?? 0), 0);
  const totalPct = Math.round(totalRaw * 100);

  const setSliderValue = (name: string, percent: number) => {
    setEdited((prev) => ({ ...(prev ?? weights), [name]: percent / 100 }));
  };

  const applyPreset = (preset: Weights) => setEdited(preset);

  const componentCountWord =
    names.length === 5 ? "five" : names.length === 4 ? "four" : `${names.length}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Subindex weights</CardTitle>
            <CardDescription>
              The headline {reportHeadlineLabel} is an equal-weighted blend of these{" "}
              {componentCountWord}. Change the mix to explore.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {names.map((name) => {
              const value = Math.round((weights[name] ?? 0) * 100);
              return (
                <div key={name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-caption">
                    <label htmlFor={`weight-${name}`} className="font-medium text-ink-600">
                      {labels[name] ?? name}
                    </label>
                    <span className="font-mono text-ink-500">{value}%</span>
                  </div>
                  <Slider
                    id={`weight-${name}`}
                    min={0}
                    max={100}
                    step={1}
                    value={[value]}
                    onValueChange={([v]) => v !== undefined && setSliderValue(name, v)}
                  />
                </div>
              );
            })}
            <div className="flex items-center justify-between border-t border-ink-100 pt-3 text-caption">
              <span>Total</span>
              <span
                className={`font-mono ${totalPct === 100 ? "text-ink-500" : "text-contraction"}`}
              >
                {totalPct}%
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => applyPreset(defaultWeights)}>
                Reset to ISM
              </Button>
              {presets.slice(1).map((preset) => (
                <Button
                  key={preset.id}
                  variant="ghost"
                  size="sm"
                  onClick={() => applyPreset(preset.weights)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recession-prediction backtest</CardTitle>
            <CardDescription>
              How often did your blend dip below 50 in the 6 months before an NBER recession?
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {backtest.evaluable === 0 ? (
              <>
                <div className="font-serif text-display-2 text-ink-400">—</div>
                <div className="text-caption text-ink-500">
                  {backtest.unevaluable.length === 0 ? (
                    <>No NBER recession began inside this date range, so there is nothing to score.</>
                  ) : (
                    <>
                      This can&apos;t be scored with the data available.{" "}
                      {backtest.unevaluable
                        .map((r, i) => {
                          const name = r.label ? `${i === 0 ? "The" : "the"} ${r.label}` : "a recession";
                          return `${name} (${formatMonth(r.peak)})`;
                        })
                        .join(" and ")}{" "}
                      began inside the date range, but there are no readings for the six months
                      before {backtest.unevaluable.length === 1 ? "it" : "them"}.
                      {gaps.length > 0 && (
                        <> The archive is missing {gaps.map(formatSpan).join(" and ")}.</>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-3">
                  <div className="font-serif text-display-2 text-ink-700">
                    {Math.round(backtest.hitRate * 100)}%
                  </div>
                  <div className="text-caption text-ink-400">
                    {backtest.hits}{" "}of {backtest.evaluable}{" "}evaluable recession
                    {backtest.evaluable === 1 ? "" : "s"}{" "}caught
                  </div>
                </div>
                {backtest.recessions > backtest.evaluable && (
                  <div className="text-caption text-ink-400">
                    {backtest.recessions - backtest.evaluable} unevaluable (no pre-window data)
                  </div>
                )}
                <div className="text-caption text-ink-500">
                  ISM default weights: {Math.round(ismBacktest.hitRate * 100)}% (
                  {ismBacktest.hits}/{ismBacktest.evaluable})
                </div>
              </>
            )}
            <p className="text-caption text-ink-400">
              The blend is a leading indicator, not a causal model. Below-50 readings can occur
              outside recession windows (false positives this dataset: {backtest.falsePositiveCount}
              ). Use this as a teaching aid, not a forecasting tool.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Custom blend vs. actual {reportHeadlineLabel}</CardTitle>
            <CardDescription>
              {pmi.observations.length} months · {pmi.observations[0]?.date} →{" "}
              {pmi.observations[pmi.observations.length - 1]?.date}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <BlendChart
              pmi={pmi.observations}
              blend={blend}
              recessions={recessions}
              actualLabel={`Actual ${reportHeadlineLabel}`}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

interface BlendChartProps {
  pmi: readonly MonthlySeries["observations"][number][];
  blend: readonly MonthlySeries["observations"][number][];
  recessions: readonly RecessionPeriod[];
  actualLabel: string;
}

function BlendChart({ pmi, blend, recessions, actualLabel }: BlendChartProps) {
  const width = 1100;
  const height = 380;
  const margin = { top: 16, right: 24, bottom: 28, left: 48 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const dates = pmi.map((p) => new Date(p.date).getTime());
  const xMin = Math.min(...dates);
  const xMax = Math.max(...dates);
  const yMin = 28;
  const yMax = 72;

  const xScale = (t: number) => margin.left + ((t - xMin) / (xMax - xMin)) * innerW;
  const yScale = (v: number) => margin.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  const pmiPath = pathFromSeries(pmi, xScale, yScale);
  const blendPath = pathFromSeries(blend, xScale, yScale);

  const yearTicks: number[] = [];
  const startYear = new Date(xMin).getFullYear();
  const endYear = new Date(xMax).getFullYear();
  for (let y = Math.ceil(startYear / 10) * 10; y <= endYear; y += 10) yearTicks.push(y);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label={`Custom-weighted blend overlaid on the actual ${actualLabel}`}
    >
      {recessions.map((r) => {
        const x1 = xScale(new Date(r.peak).getTime());
        const x2 = xScale(new Date(r.trough).getTime());
        return (
          <rect
            key={r.peak}
            x={x1}
            y={margin.top}
            width={Math.max(2, x2 - x1)}
            height={innerH}
            className="fill-ink-200/40"
          />
        );
      })}
      <line
        x1={margin.left}
        x2={width - margin.right}
        y1={yScale(50)}
        y2={yScale(50)}
        className="stroke-ink-300"
        strokeDasharray="4 4"
      />
      {yearTicks.map((y) => {
        const x = xScale(new Date(`${y}-01-01`).getTime());
        return (
          <g key={y}>
            <line
              x1={x}
              x2={x}
              y1={margin.top}
              y2={height - margin.bottom}
              className="stroke-ink-100"
            />
            <text
              x={x}
              y={height - margin.bottom + 14}
              textAnchor="middle"
              className="fill-ink-400 text-[11px]"
            >
              {y}
            </text>
          </g>
        );
      })}
      {[30, 40, 50, 60, 70].map((v) => (
        <text
          key={v}
          x={margin.left - 8}
          y={yScale(v)}
          textAnchor="end"
          dominantBaseline="middle"
          className="fill-ink-400 text-[11px]"
        >
          {v}
        </text>
      ))}
      <path d={pmiPath} className="fill-none stroke-ink-700" strokeWidth={1.4} />
      <path d={blendPath} className="fill-none stroke-accent" strokeWidth={1.4} strokeDasharray="6 3" />
      <g transform={`translate(${width - margin.right - 240}, ${margin.top + 4})`}>
        <rect width={240} height={48} rx={4} className="fill-paper opacity-90" />
        <line x1={12} x2={32} y1={20} y2={20} className="stroke-ink-700" strokeWidth={1.4} />
        <text x={40} y={23} className="fill-ink-600 text-[12px]">{actualLabel}</text>
        <line x1={12} x2={32} y1={36} y2={36} className="stroke-accent" strokeWidth={1.4} strokeDasharray="6 3" />
        <text x={40} y={39} className="fill-ink-600 text-[12px]">Your blend</text>
      </g>
    </svg>
  );
}

function pathFromSeries(
  series: readonly { date: string; value: number }[],
  xScale: (t: number) => number,
  yScale: (v: number) => number,
): string {
  // One subpath per run of months, so the chart doesn't visually interpolate
  // across the structural 2015-2020 Wayback gap.
  return splitAtGaps(series, (o) => o.date, MAX_GAP_MONTHS)
    .map((run) =>
      polylinePath(run.map((o) => [xScale(new Date(o.date).getTime()), yScale(o.value)])),
    )
    .join("");
}
