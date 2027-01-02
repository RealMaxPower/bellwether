import { z } from "zod";
import sectorsRaw from "../../../data/sectors.json";
import sectorsServicesRaw from "../../../data/sectors-services.json";
import industryMonthlyRaw from "../../../data/industry-monthly-wayback.json";
import servicesIndustryMonthlyRaw from "../../../data/services-industry-monthly-wayback.json";
import { isoDateSchema, sourceUrlSchema } from "./primitives";
import { industryMonthlyFileSchema, type IndustryMonthlyFile } from "./schemas";

export const regimeSchema = z.object({
  id: z.string(),
  label: z.string(),
  range: z.string(),
});

export const sectorProvenanceSchema = z.enum([
  "hand-estimate",
  "ism-licensed",
  "third-party",
  "wayback-archive",
  "no-data",
]);
export type SectorProvenance = z.infer<typeof sectorProvenanceSchema>;

export const sectorProvenanceLabels: Record<SectorProvenance, string> = {
  "hand-estimate": "Hand estimate",
  "ism-licensed": "ISM (licensed)",
  "third-party": "Third-party research",
  "wayback-archive": "Wayback / ISM monthly reports",
  "no-data": "No data",
};

export const sectorCellSchema = z
  .object({
    industry: z.string(),
    regime: z.string(),
    /**
     * null means there is no score, which is not the same as 0. The Services
     * scaffold used to ship 0 with provenance "hand-estimate" in every cell,
     * so the heatmap drew 72 unresearched cells as a measured, neutral "+0".
     */
    score: z.number().int().gte(-100).lte(100).nullable(),
    narrative: z.string(),
    provenance: sectorProvenanceSchema,
    sourceUrl: sourceUrlSchema.optional(),
  })
  .refine((c) => (c.score === null) === (c.provenance === "no-data"), {
    message: 'score must be null exactly when provenance is "no-data"',
  });

export const sectorsFileSchema = z.object({
  id: z.string(),
  title: z.string(),
  source: z.string(),
  lastVerifiedAt: isoDateSchema,
  regimes: z.array(regimeSchema).min(2),
  industries: z.array(z.string()).length(18),
  cells: z.array(sectorCellSchema).min(1),
});

export type Regime = z.infer<typeof regimeSchema>;
export type SectorCell = z.infer<typeof sectorCellSchema>;
export type SectorsFile = z.infer<typeof sectorsFileSchema>;

/** The regime whose cells are computed, by its id in both sector files. */
const PANDEMIC_REGIME = "pandemic-reshoring";

/**
 * The Pandemic & Reshoring regime starts when COVID hits manufacturing
 * (December 2019, per the regime metadata in sectors.json). Industry-level
 * Wayback rows on or after this date are used to compute per-industry
 * growth-frequency scores for the 18 cells in that regime.
 */
const PANDEMIC_REGIME_START = "2019-12-01";

/**
 * An industry needs at least this many classified months for a score.
 * Anything thinner is too noisy to override the editorial estimate.
 */
const MIN_CLASSIFIED_MONTHS = 6;

export interface IndustryScore {
  /** Months in this regime that listed the industry as growing. */
  growMonths: number;
  /** Months in the regime where the industry was listed either way. */
  classifiedMonths: number;
  /**
   * Mapped to the signed -100..+100 scale used elsewhere in the heatmap:
   *   100% growing → +100, 50% (mixed) → 0, 0% growing → -100.
   */
  score: number;
}

/**
 * One growth-frequency score per industry for the Pandemic regime, keyed by
 * canonical industry name. Manufacturing and Services share the algorithm and
 * nothing else: each file carries its own industries.
 */
export function scorePandemicIndustries(
  file: Pick<IndustryMonthlyFile, "industries" | "observations">,
): Map<string, IndustryScore> {
  const inRegime = file.observations.filter((o) => o.date >= PANDEMIC_REGIME_START);
  const scores = new Map<string, IndustryScore>();
  for (const industry of file.industries) {
    const growMonths = inRegime.filter((o) => o.growing.includes(industry)).length;
    const contractMonths = inRegime.filter((o) => o.contracting.includes(industry)).length;
    const classifiedMonths = growMonths + contractMonths;
    if (classifiedMonths < MIN_CLASSIFIED_MONTHS) continue;
    const score = Math.round((growMonths / classifiedMonths) * 200 - 100);
    scores.set(industry, { growMonths, classifiedMonths, score });
  }
  return scores;
}

function fmtMonth(iso: string): string {
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const [y, m] = iso.split("-");
  return `${months[Number(m) - 1] ?? m} ${y}`;
}

/**
 * Overlay Wayback-derived scores onto a sector file's Pandemic-regime cells.
 * A cell whose industry has too few classified months keeps what the file
 * says, as does every other regime: no comparable primary-source data exists
 * for those eras.
 *
 * @param reports how the narrative names ISM's publication.
 */
function overlayPandemicScores(
  base: SectorsFile,
  monthlyRaw: unknown,
  reports: string,
): SectorsFile {
  const monthly = industryMonthlyFileSchema.parse(monthlyRaw);
  const inRegime = monthly.observations.filter((o) => o.date >= PANDEMIC_REGIME_START);
  const first = inRegime[0];
  const last = inRegime.at(-1);
  if (!first || !last) return base;

  const scores = scorePandemicIndustries(monthly);
  const cells = base.cells.map((c) => {
    const s = c.regime === PANDEMIC_REGIME ? scores.get(c.industry) : undefined;
    if (!s) return c;
    return {
      ...c,
      score: s.score,
      provenance: "wayback-archive" as const,
      narrative: `Reported growth in ${s.growMonths} of ${s.classifiedMonths} classified months between ${fmtMonth(first.date)} and ${fmtMonth(last.date)} (per ISM monthly ${reports} archived on Wayback). Score maps growth-share to the signed −100…+100 scale: 50% growing = 0.`,
      // The earliest report that contributed stands in for all of them.
      sourceUrl: first.sourceUrl,
    };
  });
  return { ...base, cells };
}

/**
 * Manufacturing heatmap data: the static sectors file with the 18
 * Pandemic-regime cells computed. The other regimes (Bretton Woods,
 * Stagflation, Great Moderation, Crisis & Recovery) are editorial estimates.
 */
export function loadSectors(): SectorsFile {
  return overlayPandemicScores(
    sectorsFileSchema.parse(sectorsRaw),
    industryMonthlyRaw,
    "Reports on Business",
  );
}

/**
 * Services / NMI heatmap data. Starts from a 90-cell scaffold (18 services
 * industries × 5 policy regimes) where every cell ships with no score
 * (`score: null`, provenance "no-data") and a narrative explaining either
 * (a) the regime predates Services PMI's 1997 launch, or (b) editorial
 * research is pending. Only the Pandemic regime is computed; the other four
 * stay "no data".
 */
export function loadSectorsServices(): SectorsFile {
  return overlayPandemicScores(
    sectorsFileSchema.parse(sectorsServicesRaw),
    servicesIndustryMonthlyRaw,
    "Services Reports on Business",
  );
}
