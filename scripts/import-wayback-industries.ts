/**
 * Extract the per-month Manufacturing industry growth and contraction lists
 * from the captures import-wayback-ism.ts already verified. How it works:
 * scripts/lib/wayback-industries.ts.
 *
 * Reads:  data/pmi-wayback.json (URL list)
 *         data/sectors.json     (the canonical 18-industry vocabulary)
 * Writes: data/industry-monthly-wayback.json
 *
 *   npm run import-wayback-industries
 *   npm run import-wayback-industries -- --rebuild-from=2026-07-01
 */

import { runImporter } from "./lib/wayback";
import { importIndustries } from "./lib/wayback-industries";
import { MANUFACTURING } from "./lib/wayback-sectors";

runImporter((ctx) => importIndustries(MANUFACTURING, ctx), { maxRetries: 2 });
