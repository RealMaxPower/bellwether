import { z } from "zod";

/**
 * Field schemas shared by every data and content file. They are in their own
 * module because policy-schema.ts and scenarios.ts are imported by client
 * components, which should not pull in all of schemas.ts for a date check.
 */

/** A real calendar date, YYYY-MM-DD. */
export const isoDateSchema = z.iso.date("expected YYYY-MM-DD");

/** The first of a month — how every monthly observation is dated. */
export const monthStartSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, "expected YYYY-MM-01");

/**
 * Any https URL. Use this, never a bare `z.url()`, for anything rendered as an
 * `href`: `z.url()` accepts `javascript:` and `data:` URLs.
 */
export const httpsUrlSchema = z.url({
  protocol: /^https$/,
  error: "expected an https URL",
  // Skip later checks on failure, so they can assume the URL parses.
  abort: true,
});

/**
 * Hosts a data citation may point at. Every sourceUrl under data/ is written
 * by a scraper reading untrusted remote HTML, and ends up rendered as an
 * `href`, so a poisoned row in an auto-generated data PR would be an XSS
 * vector. (Those PRs are thousands of lines of JSON churn; a single altered
 * URL is not something review reliably catches.)
 *
 * Keep in sync with the importers in scripts/:
 *   web.archive.org  — import-wayback-*.ts
 *   ismworld.org     — ISM primary releases
 *   prnewswire.com   — import-prnewswire-ism.ts
 *   nber.org         — recession dating, verified by verify-nber.ts
 *   forecasts.org    — import-forecastsorg.ts historical mirror
 *   stlouisfed.org   — FRED
 */
const CITATION_HOSTS = [
  "web.archive.org",
  "ismworld.org",
  "prnewswire.com",
  "nber.org",
  "forecasts.org",
  "stlouisfed.org",
] as const;

/** An https URL on a known citation host. */
export const sourceUrlSchema = httpsUrlSchema.refine((raw) => {
  const { hostname } = new URL(raw);
  // Match the registrable domain so `www.` and other subdomains pass, while
  // `nber.org.evil.com` and `notnber.org` do not.
  return CITATION_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}, `sourceUrl must be on a known citation host (${CITATION_HOSTS.join(", ")})`);
