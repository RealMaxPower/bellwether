import type { Metadata } from "next";
import { HeatmapPage } from "@/components/heatmap/heatmap-page";

export const metadata: Metadata = {
  title: "Services Sector Heatmap",
  description:
    "Eighteen non-manufacturing industries against five US policy regimes, scored from ISM Services reports where the data exists and marked n/a where it does not.",
};

export default function Page() {
  return <HeatmapPage report="services" />;
}
