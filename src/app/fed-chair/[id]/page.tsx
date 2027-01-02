import { notFound } from "next/navigation";
import { ScenarioRunner } from "@/components/fed-chair/scenario-runner";
import { MiniExhibit } from "@/components/background/mini-exhibit";
import { findScenario, revealEnd, scenarios } from "@/lib/fed-chair/scenarios";
import { toChartPoints } from "@/lib/data/chart-points";
import { getMergedPMI, getRecessions } from "@/lib/data/series";
import { getScenarioChair } from "@/lib/background/lookup";

export function generateStaticParams() {
  return scenarios.map((s) => ({ id: s.id }));
}

export default async function FedChairScenarioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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
