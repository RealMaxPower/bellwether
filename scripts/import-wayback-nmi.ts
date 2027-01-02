/**
 * Fill the Services PMI / NMI series from the Wayback Machine. The Services
 * counterpart of import-wayback-ism.ts; how it works is in
 * scripts/lib/wayback-headline.ts.
 *
 * Output: data/nmi-wayback.json
 *
 *   npm run import-wayback-nmi                       # 2014-09 → two months ago
 *   npm run import-wayback-nmi -- 2014-09 2014-12    # explicit range
 */

import { runImporter } from "./lib/wayback";
import { importHeadline } from "./lib/wayback-headline";
import { SERVICES } from "./lib/wayback-sectors";

runImporter((ctx) => importHeadline(SERVICES, ctx), { maxRetries: 3 });
