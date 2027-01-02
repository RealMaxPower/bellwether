/**
 * Pulling the overall growth and contraction industry lists out of an ISM
 * Report on Business page.
 *
 * Extracted from the Manufacturing and Services industry importers, which held
 * a copy each and call main() on import, so no test could reach either copy.
 *
 * ISM rewords these sentences without notice, and every reword so far has
 * failed silently: the contraction list comes back empty, and because
 * loadSectors() scores a heatmap cell by growth share, g/(g+c), an empty list
 * does not blank the panel — it pins every cell toward +100. When a new
 * wording turns up, add it to industry-lists.test.ts first.
 */

import { verblessContractionRe } from "./verbless-contraction";

/**
 * A month with no contracting industry at all is real only in a strong
 * expansion. Every genuine one on record has a headline of 55.3 or higher, so
 * an empty list below this is a sentence the parser did not recognise.
 *
 * Shared by the importers, which refuse to store such a row, and by
 * src/lib/data/freshness.test.ts, which refuses to let one ship.
 */
export const EMPTY_CONTRACTION_MIN_HEADLINE = 55;

/**
 * Strip HTML tags and decode the entities ISM actually uses, leaving plain
 * text we can regex against. Collapses whitespace.
 */
export function pageText(html: string): string {
  return (
    html
      .replace(/<[^>]+>/g, " ")
      .replace(/&rsquo;/g, "'")
      .replace(/&lsquo;/g, "'")
      .replace(/&ldquo;/g, '"')
      .replace(/&rdquo;/g, '"')
      .replace(/&mdash;/g, "—")
      .replace(/&ndash;/g, "–")
      .replace(/&nbsp;/g, " ")
      .replace(/&#8217;/g, "'")
      // Decode &amp; last so we never double-unescape (e.g. &amp;lt; -> &lt;).
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
  );
}

/**
 * Shortest loose key the prefix fallback will act on. An item with no letters
 * in it has the key "", and every string starts with "", so it used to come
 * back as the first canonical industry; one- and two-letter scraps matched the
 * same way. Four still admits the shortest real truncations ("Wood", "Food",
 * "Arts") and is long enough that no two canonical names share it.
 */
const MIN_PREFIX_KEY_LENGTH = 4;

export type Normalizer = (raw: string) => string | null;

/**
 * Build a normalizer: maps ISM's looser names ("Food, Beverage & Tobacco
 * Products") to the canonical names in the sector file ("Food, Beverage &
 * Tobacco"). Returns null if no match — the caller logs unmatched names so the
 * sector's alias map can be extended.
 *
 * `aliases` is for spellings the prefix fallback cannot reach, keyed the way
 * names are compared: lowercase letters only.
 */
export function makeNormalizer(
  canonical: readonly string[],
  aliases: Readonly<Record<string, string>> = {},
): Normalizer {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const canonByKey = new Map(canonical.map((c) => [key(c), c]));
  for (const [k, v] of Object.entries(aliases)) canonByKey.set(k, v);
  return (raw) => {
    const k = key(raw);
    const exact = canonByKey.get(k);
    if (exact !== undefined) return exact;
    if (k.length < MIN_PREFIX_KEY_LENGTH) return null;
    // Fallback: prefix match — sometimes ISM appends or trims words.
    for (const [ck, cv] of canonByKey) {
      if (k.startsWith(ck) || ck.startsWith(k)) return cv;
    }
    return null;
  };
}

export interface OverallLists {
  /** Canonical names, in the order ISM wrote them. */
  growing: string[];
  contracting: string[];
  /** Items the normalizer did not recognise, verbatim. */
  unknown: string[];
}

/**
 * ISM also writes "manufacturing industries", "services industries",
 * "non-manufacturing industries" and "NMI industries". The patterns are
 * unanchored, so the bare noun matches inside all of them.
 */
const NOUN = "(?:industries|industry)";

const REPORTING = "(?:reporting|reported|that\\s+reported)";

/**
 * How far the contraction list may sit from the growth list. Some subindex
 * lists cannot be told from the overall list by wording alone: under a
 * "Production" heading ISM drops the subindex name from the second sentence —
 * "The eight industries reporting a decrease in May, in the following order,
 * are: …" — which satisfies every month-anchored pattern below. Position
 * separates them cleanly. Measured on real pages, a genuine overall
 * contraction list begins 10-11 characters after the overall growth list ends
 * (it is the very next sentence), while that Production list sits ~9,300
 * characters away under its own heading.
 */
const MAX_GAP_FROM_GROWTH = 600;

/**
 * Pull the OVERALL (headline-PMI) growth and contraction lists out of one
 * page's plain text.
 *
 * Wordings seen across page eras and both reports:
 *   "industries reporting growth in {Month} in (the following )?order are: …"
 *   "industries reported growth in {Month}, in the following order: …"
 *   "industries that reported growth in {Month} are: …"
 *   "industries reporting growth in {Month} — listed in order — are: …"
 *   "industries reporting a contraction in the month of {Month} are: …"
 *   "the only industry reporting contraction in {Month} is X."
 *   "the three industries in contraction are: …"
 *   "the only industry in contraction was X."
 */
export function extractOverallLists(
  text: string,
  monthName: string,
  normalize: Normalizer,
): OverallLists {
  // The crucial constraint: NO subindex name between "in" and "{Month}" — that
  // is what stops "reporting a decrease in new orders in {Month}" being read
  // as the overall list. Only the fixed qualifier "the month of" may sit in
  // that slot; anything else fails to match, by design.
  const IN_MONTH = `\\s+in\\s+(?:the\\s+month\\s+of\\s+)?${monthName}\\b`;
  // The lead-in between "{Month}" and the list ("— listed in order —",
  // ", in the following order,") must stay inside one sentence: excluding
  // "." as well as ":" stops a short list sentence from running on into the
  // next one, where "WHAT RESPONDENTS ARE SAYING" offers a case-insensitive
  // `are` and the capture swallows a respondent quote.
  const LIST = `[^.:]{0,120}?(?::|\\bare\\b)\\s*([A-Z][^.]+?)(?:\\.|$)`;

  const overallRe = (verb: string) =>
    new RegExp(`${NOUN}(?:[^.]{0,80}?)?${REPORTING}\\s+(?:a\\s+)?${verb}${IN_MONTH}${LIST}`, "i");

  // A one-industry month is written without a colon or "are":
  //   "The only industry reporting contraction in May is Wood Products."
  // `is` deliberately does NOT join the delimiter alternation above: on a
  // plural sentence it fires on the first stray "is" in the lead-in prose
  // and captures that instead of the list. Requiring the singular "only
  // industry" keeps it from ever competing with a real list. Either tense,
  // because ISM moved the verbless form to "was" in 2026 without notice.
  const singularRe = (verb: string) =>
    new RegExp(
      `\\bonly\\s+industry\\s+${REPORTING}\\s+(?:a\\s+)?${verb}${IN_MONTH}` +
        `\\s+(?:is|was)\\s+([A-Z][^.]+?)(?:\\.|$)`,
      "i",
    );

  const match = (verb: string) => overallRe(verb).exec(text) ?? singularRe(verb).exec(text);

  const out: OverallLists = { growing: [], contracting: [], unknown: [] };

  function absorb(list: string, side: "growing" | "contracting") {
    // Each item is separated by ";"; the last is preceded by "; and".
    const items = list
      .trim()
      .split(/;|,\s+and\s+|\s+and\s+(?=[A-Z])/)
      .map((s) => s.replace(/^\s*and\s+/i, "").trim())
      .filter((s) => s.length > 0);
    for (const raw of items) {
      const canon = normalize(raw);
      if (canon) {
        if (!out[side].includes(canon)) out[side].push(canon);
      } else {
        out.unknown.push(raw);
      }
    }
  }

  const growth = match("growth");
  if (growth) absorb(growth[1]!, "growing");

  const growthEnd = growth ? growth.index + growth[0].length : null;
  const nearGrowth = (m: RegExpExecArray | null) =>
    m && (growthEnd === null || Math.abs(m.index - growthEnd) <= MAX_GAP_FROM_GROWTH) ? m : null;

  // First match wins. These are alternative phrasings of the SAME overall
  // list across page eras, not separate lists to be concatenated: "a
  // decrease" is the pre-2015 wording of "contraction". Running them all and
  // appending is how eight months between 2020-08 and 2021-12 ended up
  // listing an industry as both growing and contracting.
  const contraction =
    nearGrowth(match("contraction")) ??
    nearGrowth(match("a\\s+decrease")) ??
    // 2026 pages introduced a verbless form with no month token. See
    // verbless-contraction.ts; it is only safe as a near-growth fallback.
    nearGrowth(verblessContractionRe(NOUN).exec(text));
  if (contraction) absorb(contraction[1]!, "contracting");

  return out;
}
