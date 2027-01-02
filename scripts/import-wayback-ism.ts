/**
 * Fill the post-2014 Manufacturing PMI gap from the Wayback Machine.
 * How it works: scripts/lib/wayback-headline.ts.
 *
 * Output: data/pmi-wayback.json
 *
 *   npm run import-wayback                       # 2014-09 → two months ago
 *   npm run import-wayback -- 2014-09 2014-12    # explicit range
 */

import { runImporter } from "./lib/wayback";
import { importHeadline } from "./lib/wayback-headline";
import { MANUFACTURING } from "./lib/wayback-sectors";

runImporter((ctx) => importHeadline(MANUFACTURING, ctx), { maxRetries: 3 });
