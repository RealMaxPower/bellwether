/**
 * Extract the four headline Services subindices from the captures that
 * import-wayback-nmi.ts already verified for the headline. How it works:
 * scripts/lib/wayback-subindices.ts.
 *
 * Reads:  data/nmi-wayback.json
 * Writes: data/nmi-subindices-wayback.json
 *
 *   npm run import-wayback-nmi-subindices            # every month without a row
 *   npm run import-wayback-nmi-subindices -- 2024    # only dates starting 2024
 */

import { runImporter } from "./lib/wayback";
import { SERVICES } from "./lib/wayback-sectors";
import { importSubindices } from "./lib/wayback-subindices";

runImporter((ctx) => importSubindices(SERVICES, ctx), { maxRetries: 2 });
