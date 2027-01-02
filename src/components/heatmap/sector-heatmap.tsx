"use client";

import * as React from "react";
import { X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { sectorProvenanceLabels, type SectorsFile, type SectorCell } from "@/lib/data/sectors";
import { RegimeChip } from "@/components/background/regime-chip";
import { chairSurname, getRegimeChair } from "@/lib/background/lookup";
import { cn } from "@/lib/utils";

export interface SectorHeatmapProps {
  data: SectorsFile;
}

/** "+42", "-17", or "n/a" for a cell with no score. */
function formatScore(score: number | null): string {
  if (score === null) return "n/a";
  return `${score >= 0 ? "+" : ""}${score}`;
}

export function SectorHeatmap({ data }: SectorHeatmapProps) {
  const [active, setActive] = React.useState<SectorCell | null>(null);
  const cellLookup = React.useMemo(() => {
    const m = new Map<string, SectorCell>();
    for (const c of data.cells) m.set(`${c.industry}__${c.regime}`, c);
    return m;
  }, [data.cells]);

  const hasEstimates = data.cells.some((c) => c.provenance === "hand-estimate");
  const hasNoData = data.cells.some((c) => c.score === null);
  const activeRegime = active ? data.regimes.find((r) => r.id === active.regime) : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardContent className="space-y-3 px-5 py-5">
            <h3 className="font-serif text-title-2 text-ink-700">Color scale</h3>
            <div className="space-y-2 text-caption text-ink-500">
              <div className="h-3 w-full rounded-full bg-linear-to-r from-contraction via-ink-200 to-expansion" />
              <div className="flex justify-between text-[11px] text-ink-400">
                <span>-100 contraction</span>
                <span>0 mixed</span>
                <span>+100 expansion</span>
              </div>
            </div>
            <p className="text-caption text-ink-400">
              Score is net expansion vs. contraction frequency for an industry across a regime.
              Pandemic-regime cells are computed from primary ISM monthly reports (Wayback
              archive){hasEstimates && <>; earlier regimes are editorial estimates</>}.
              {hasNoData && (
                <>
                  {" "}
                  Cells marked <span className="font-mono">n/a</span> have no data, which is not
                  the same as a score of 0.
                </>
              )}{" "}
              The provenance badge in the detail card says which is which.
            </p>
          </CardContent>
        </Card>

        {/*
          Below lg the sidebar sits above an 18-row table, so a detail card
          rendered here is off-screen by the time a cell is tapped and the tap
          appears to do nothing. There the card is pinned to the bottom of the
          viewport instead. The wrapper is always mounted so the live region
          exists before its content changes and the selection is announced.
        */}
        <div
          aria-live="polite"
          className={cn(
            active &&
              "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:max-h-[50vh] max-lg:overflow-y-auto",
          )}
        >
          {active && (
            <Card className="max-lg:border-x-0 max-lg:border-b-0">
              <CardContent className="relative space-y-2 px-5 py-5">
                <button
                  type="button"
                  onClick={() => setActive(null)}
                  aria-label="Close cell details"
                  className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center border border-paper-edge text-ink-400 transition-colors hover:border-ink-700 hover:text-ink-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
                <p className="pr-8 text-caption uppercase tracking-wider text-accent-dark">
                  {activeRegime?.label}
                </p>
                <h3 className="font-serif text-title-2 text-ink-700">{active.industry}</h3>
                <p className="font-mono text-caption text-ink-400">
                  {active.score === null ? "No data" : `Score ${formatScore(active.score)}`}
                </p>
                <p className="text-body text-ink-600">{active.narrative}</p>
                <p className="text-[11px] text-ink-400">
                  <span
                    className={`inline-flex items-center rounded-sm px-1.5 py-0.5 font-sans uppercase tracking-wider ${
                      active.provenance === "hand-estimate"
                        ? "bg-accent-dark/15 text-accent-dark"
                        : "bg-ink-100 text-ink-500"
                    }`}
                  >
                    {sectorProvenanceLabels[active.provenance]}
                  </span>
                  {active.sourceUrl && (
                    <a
                      href={active.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 underline hover:text-ink-700"
                    >
                      source
                    </a>
                  )}
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </aside>

      {/* Padding keeps the last rows clear of the pinned detail card. */}
      <div className={cn("overflow-x-auto", active && "max-lg:pb-[50vh]")}>
        <table className="w-full border-separate border-spacing-1 text-caption">
          <thead>
            <tr>
              <th className="sticky left-0 bg-paper text-left text-caption font-medium text-ink-400">
                Industry
              </th>
              {data.regimes.map((regime) => {
                const chair = getRegimeChair(regime.id);
                return (
                  <th
                    key={regime.id}
                    className="px-2 pb-2 text-left text-caption text-ink-500"
                    scope="col"
                  >
                    {chair && (
                      <div className="mb-1.5">
                        <RegimeChip entry={chair} chairLabel={chairSurname(chair)} />
                      </div>
                    )}
                    <div className="font-medium text-ink-600">{regime.label}</div>
                    <div className="text-[11px] text-ink-400">{regime.range}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {data.industries.map((industry) => (
              <tr key={industry}>
                <th
                  className="sticky left-0 bg-paper py-1 pr-3 text-left text-caption font-medium text-ink-600"
                  scope="row"
                >
                  {industry}
                </th>
                {data.regimes.map((regime) => {
                  const cell = cellLookup.get(`${industry}__${regime.id}`);
                  return (
                    <td key={regime.id} className="p-0">
                      <HeatmapCell
                        cell={cell}
                        regimeLabel={regime.label}
                        onSelect={setActive}
                        active={active !== null && active === cell}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HeatmapCell({
  cell,
  regimeLabel,
  onSelect,
  active,
}: {
  cell: SectorCell | undefined;
  regimeLabel: string;
  onSelect: (cell: SectorCell | null) => void;
  active: boolean;
}) {
  if (!cell) return <div className="h-9 rounded-sm border border-dashed border-ink-100" />;
  const label = formatScore(cell.score);
  return (
    <button
      type="button"
      onClick={() => onSelect(active ? null : cell)}
      aria-pressed={active}
      // The visible text is only the score; without this a screen reader
      // hears ninety buttons called "+12", "-40", "n/a".
      aria-label={`${cell.industry}, ${regimeLabel}: ${
        cell.score === null ? "no data" : `score ${label}`
      }`}
      className={cn(
        "flex h-9 w-full items-center justify-center rounded-sm font-mono text-[11px] transition-shadow",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-700",
        scoreToTone(cell.score),
        active
          ? "ring-2 ring-accent ring-offset-1 ring-offset-paper"
          : "hover:ring-1 hover:ring-accent/60",
      )}
      title={`${cell.industry} — ${cell.narrative}`}
    >
      {label}
    </button>
  );
}

function scoreToTone(score: number | null): string {
  // No score is drawn as an empty, dashed cell so it cannot be read as the
  // neutral bucket below.
  // (ink-200 is the page colour in dark mode, hence the dark: override.)
  if (score === null) return "border border-dashed border-ink-200 text-ink-400 dark:border-ink-300";
  // Map score [-100, +100] to one of 7 buckets for color stability across cells.
  if (score <= -50) return "bg-contraction text-paper";
  if (score <= -20) return "bg-contraction/60 text-paper";
  if (score <= -5) return "bg-contraction/30 text-ink-700";
  if (score < 5) return "bg-ink-100 text-ink-500";
  if (score < 20) return "bg-expansion/30 text-ink-700";
  if (score < 50) return "bg-expansion/60 text-paper";
  return "bg-expansion text-paper";
}
