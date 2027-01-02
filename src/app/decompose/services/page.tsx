import type { Metadata } from "next";
import { DecomposePage } from "@/components/decompose/decompose-page";

export const metadata: Metadata = {
  title: "Decompose the Services PMI",
  description:
    "Reweight the four subindices behind the ISM Services PMI and compare your blend with the actual series.",
};

export default function Page() {
  return <DecomposePage report="services" />;
}
