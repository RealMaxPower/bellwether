/**
 * Extract the five Manufacturing subindices from the captures that
 * import-wayback-ism.ts already verified for the headline. How it works:
 * scripts/lib/wayback-subindices.ts.
 *
 * Reads:  data/pmi-wayback.json
 * Writes: data/pmi-subindices-wayback.json
 *
 *   npm run import-wayback-subindices            # every month without a row
 *   npm run import-wayback-subindices -- 2024    # only dates starting 2024
 */

import { runImporter } from "./lib/wayback";
import { MANUFACTURING } from "./lib/wayback-sectors";
import { importSubindices } from "./lib/wayback-subindices";

runImporter((ctx) => importSubindices(MANUFACTURING, ctx), { maxRetries: 2 });
