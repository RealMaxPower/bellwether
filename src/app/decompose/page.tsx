import type { Metadata } from "next";
import { DecomposePage } from "@/components/decompose/decompose-page";

export const metadata: Metadata = {
  title: "Decompose the Manufacturing PMI",
  description:
    "Reweight the five subindices behind the ISM Manufacturing PMI and compare your blend with the actual series.",
};

export default function Page() {
  return <DecomposePage report="manufacturing" />;
}
