/**
 * Extract the per-month Services industry growth and contraction lists from
 * the captures import-wayback-nmi.ts already verified. How it works:
 * scripts/lib/wayback-industries.ts.
 *
 * Reads:  data/nmi-wayback.json        (URL list)
 *         data/sectors-services.json   (the canonical 18-industry vocabulary)
 * Writes: data/services-industry-monthly-wayback.json
 *
 *   npm run import-wayback-nmi-industries
 *   npm run import-wayback-nmi-industries -- --rebuild-from=2026-07-01
 */

import { runImporter } from "./lib/wayback";
import { importIndustries } from "./lib/wayback-industries";
import { SERVICES } from "./lib/wayback-sectors";

runImporter((ctx) => importIndustries(SERVICES, ctx), { maxRetries: 2 });
