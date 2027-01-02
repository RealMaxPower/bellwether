import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScenarioRunner } from "@/components/fed-chair/scenario-runner";
import { MiniExhibit } from "@/components/background/mini-exhibit";
import { findScenario, revealEnd, scenarios } from "@/lib/fed-chair/scenarios";
import { toChartPoints } from "@/lib/data/chart-points";
import { getMergedPMI, getRecessions } from "@/lib/data/series";
import { getScenarioChair } from "@/lib/background/lookup";
import { formatMonth } from "@/lib/utils";

// Every scenario is built ahead of time, so any other id is a 404 without
// running a function.
export const dynamicParams = false;

export function generateStaticParams() {
  return scenarios.map((s) => ({ id: s.id }));
}

interface ScenarioPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: ScenarioPageProps): Promise<Metadata> {
  const scenario = findScenario((await params).id);
  if (!scenario) notFound();
  return {
    title: `Fed Chair: ${scenario.era}`,
    description:
      `${scenario.hookQuestion} Make ${scenario.protagonist}’s rate decision with data through ` +
      `${formatMonth(scenario.dataCutoff)}, then see what happened.`,
  };
}

export default async function FedChairScenarioPage({ params }: ScenarioPageProps) {
  const { id } = await params;
  const scenario = findScenario(id);
  if (!scenario) notFound();

  // Month and value only, and nothing past the reveal window: the runner is a
  // client component, so this is what gets serialized into the page. Sending
  // the whole series with a citation URL per row cost 119 KB a scenario.
  const lastMonth = revealEnd(scenario);
  const pmiPoints = toChartPoints(
    getMergedPMI().observations.filter((o) => o.date <= lastMonth),
  );
  const recessions = getRecessions();
  const chairEntry = getScenarioChair(id);

  return (
    <div className="container py-10 md:py-14">
      {chairEntry && (
        <div className="mb-8">
          <MiniExhibit entry={chairEntry} />
        </div>
      )}
      <ScenarioRunner
        key={scenario.id}
        scenario={scenario}
        pmiObservations={pmiPoints}
        recessions={recessions.periods}
      />
    </div>
  );
}
