import type { Metadata } from "next";
import { HeatmapPage } from "@/components/heatmap/heatmap-page";

export const metadata: Metadata = {
  title: "Manufacturing Sector Heatmap",
  description:
    "Eighteen manufacturing industries scored across five US policy regimes from 1948 to today, with the source or estimate behind every cell.",
};

export default function Page() {
  return <HeatmapPage report="manufacturing" />;
}
