import Link from "next/link";
import { SectorHeatmap } from "@/components/heatmap/sector-heatmap";
import { PageHero } from "@/components/layout/page-hero";
import { GlossaryTerm } from "@/components/ui/glossary-term";
import { loadSectors, loadSectorsServices } from "@/lib/data/sectors";
import { getMergedNMI, getMergedPMI } from "@/lib/data/series";
import { cn } from "@/lib/utils";

type Report = "manufacturing" | "services";

/**
 * The heatmap for one report. `/heatmap` and `/heatmap/services` each render
 * this with a fixed `report`, so both are built once as static pages. The
 * report used to come from `?report=services`, and reading the query string
 * made the route render on every request.
 */
export function HeatmapPage({ report }: { report: Report }) {
  // Loaded for both views: the toggle describes Services whichever is on screen.
  const servicesSectors = loadSectorsServices();
  const sectors = report === "services" ? servicesSectors : loadSectors();
  // The headline series of the report on screen. This read Manufacturing for
  // both, so the Services view claimed coverage from 1948.
  const headline = report === "services" ? getMergedNMI() : getMergedPMI();
  const first = headline.observations[0];
  const last = headline.observations[headline.observations.length - 1];
  if (!first || !last) throw new Error("Headline series has no observations");
  const seriesStart = first.date.slice(0, 4);
  const seriesEnd = last.date.slice(0, 4);

  const waybackCells = sectors.cells.filter((c) => c.provenance === "wayback-archive").length;
  const handEstimateCells = sectors.cells.filter((c) => c.provenance === "hand-estimate").length;
  const noDataCells = sectors.cells.filter((c) => c.score === null).length;

  const servicesCells = servicesSectors.cells;
  const servicesScored = servicesCells.filter((c) => c.score !== null).length;

  return (
    <div className="bg-paper">
      <PageHero
        number={4}
        eyebrow="Sector Heatmap"
        headline={
          <>
            The aggregate is the <em>average</em>.
          </>
        }
        lede={
          report === "services" ? (
            <>
              Behind the <GlossaryTerm slug="services-pmi">Services PMI</GlossaryTerm> sit
              eighteen non-manufacturing industries, from Construction to Health Care.{" "}
              {waybackCells > 0 ? (
                <>
                  So far only the Pandemic &amp; Reshoring column of the matrix below is scored,
                  from primary ISM Services Reports on Business; the other {noDataCells} cells
                  show n/a.
                </>
              ) : (
                <>
                  The matrix below has no scores yet: every cell shows n/a, pending research from
                  primary ISM Services Reports on Business.
                </>
              )}{" "}
              Three of the five policy regimes (Bretton Woods, Stagflation, much of Great
              Moderation) predate Services PMI&apos;s 1997 launch, so no primary-source data
              exists for those eras.
            </>
          ) : (
            <>
              Behind the headline <GlossaryTerm slug="pmi">PMI</GlossaryTerm> sit eighteen
              industries. Apparel collapsed; semiconductors boomed. The matrix below maps each
              industry against five policy regimes, so you can see who won and who lost under
              what.
            </>
          )
        }
        meta={[
          { label: "Series", value: report === "services" ? "NMI" : "NAPM" },
          { label: "Frequency", value: "Monthly" },
          { label: "Source", value: "ISM ROB" },
          { label: "Coverage", value: `${seriesStart} → ${seriesEnd}` },
        ]}
      />

      <div className="mx-auto max-w-[1280px] px-8 py-7">
        <ReportToggle
          active={report}
          servicesSub={
            servicesScored === 0
              ? "18 industries · data forthcoming"
              : `18 industries · ${servicesScored} of ${servicesCells.length} cells scored`
          }
        />

        {report === "services" ? (
          <p className="mb-6 max-w-[80ch] border-l-2 border-oxblood/60 bg-paper-2/50 px-4 py-3 font-serif text-[13px] leading-snug text-ink-500">
            <strong className="not-italic font-sans text-[10px] font-semibold uppercase tracking-[0.12em] text-oxblood">
              Mixed provenance
            </strong>
            <br />
            The {waybackCells}{" "}Pandemic &amp; Reshoring cells are computed from primary ISM
            monthly Services Reports on Business (<GlossaryTerm slug="rob">ROB</GlossaryTerm>)
            archived on the Wayback Machine — score is each industry&apos;s growth-month
            percentage, mapped to the −100…+100 scale. The other{" "}
            {noDataCells}{" "}cells across four pre-Pandemic regimes have no data yet and show
            &quot;n/a&quot;, pending editorial research; three of those four regimes
            (Bretton Woods, Stagflation, most of the Great Moderation) predate Services
            PMI&apos;s 1997 launch entirely and will permanently remain &quot;n/a&quot;. Hover or
            click a cell for its citation chain;{" "}
            <Link href="/about-the-data" className="underline hover:text-ink-700">
              the data ledger
            </Link>{" "}
            tracks every cell&apos;s provenance.
          </p>
        ) : (
          <p className="mb-6 max-w-[68ch] border-l-2 border-oxblood/60 bg-paper-2/50 px-4 py-3 font-serif text-[13px] leading-snug text-ink-500">
            <strong className="not-italic font-sans text-[10px] font-semibold uppercase tracking-[0.12em] text-oxblood">
              Mixed provenance
            </strong>
            <br />
            The {waybackCells}{" "}Pandemic &amp; Reshoring cells are computed from primary ISM
            monthly Reports on Business (<GlossaryTerm slug="rob">ROB</GlossaryTerm>) archived
            on the Wayback Machine — score is each industry&apos;s growth-month percentage,
            mapped to the −100…+100 scale. The other{" "}
            {handEstimateCells}{" "}cells across four regimes
            remain editorial estimates because comparable per-month industry-level data
            isn&apos;t publicly archived for those eras. Hover or click a cell for its citation
            chain;{" "}
            <Link href="/about-the-data" className="underline hover:text-ink-700">
              the data ledger
            </Link>{" "}
            tracks every cell&apos;s provenance.
          </p>
        )}
        {/* Keyed so a cell selected in one report is not carried into the other. */}
        <SectorHeatmap key={report} data={sectors} />
      </div>
    </div>
  );
}

function ReportToggle({ active, servicesSub }: { active: Report; servicesSub: string }) {
  const tabs: { report: Report; href: string; label: string; sub: string }[] = [
    {
      report: "manufacturing",
      href: "/heatmap",
      label: "Manufacturing",
      sub: "18 industries · 1948→",
    },
    {
      report: "services",
      href: "/heatmap/services",
      label: "Services",
      sub: servicesSub,
    },
  ];
  return (
    <div className="mb-6 inline-flex border border-paper-edge bg-paper">
      {tabs.map((t) => {
        const isActive = active === t.report;
        return (
          <Link
            key={t.report}
            href={t.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-col px-5 py-2.5 font-sans text-[11px] uppercase tracking-[0.08em] transition-colors",
              isActive
                ? "bg-oxblood text-paper"
                : "text-ink-400 hover:bg-paper-2 hover:text-ink-700",
            )}
          >
            <span className="font-semibold">{t.label}</span>
            <span
              className={cn(
                "mt-0.5 text-[10px] tracking-normal",
                isActive ? "text-paper/70" : "text-ink-400",
              )}
            >
              {t.sub}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
