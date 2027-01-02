import type { MetadataRoute } from "next";
import { scenarios } from "@/lib/fed-chair/scenarios";
import { SITE_URL } from "@/lib/site";

// /style-guide is left out: it returns 404 in production. e2e/smoke.spec.ts
// checks this list against the pages it visits, so a new page cannot be
// forgotten here once it has a smoke test.
const PAGES = [
  "/",
  "/decompose",
  "/decompose/services",
  "/fed-chair",
  ...scenarios.map((s) => `/fed-chair/${s.id}`),
  "/heatmap",
  "/heatmap/services",
  "/pmi-explained",
  "/background",
  "/about",
  "/about-the-data",
];

// No lastModified: these pages change when the data or the copy does, and a
// build date would claim every page changed on every deploy.
export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((page) => ({ url: new URL(page, SITE_URL).href }));
}
