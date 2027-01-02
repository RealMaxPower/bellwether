/**
 * Exit-code decision for scripts/import-prnewswire-ism.ts.
 *
 * Lives here, not in the importer, so a test can import it: the importer
 * calls main() at module scope and would start fetching.
 */

/**
 * The kinds ("manufacturing", "services") that the listing offered but for
 * which no row survived verification.
 *
 * One bad row is a bad release page and is just dropped. A whole kind failing
 * is different: it means the check itself has stopped working — PRNewswire
 * changed its <title> wording, or began refusing the fetches. The importer
 * used to drop every row, write nothing and exit 0, so the refresh carried on
 * and the curated series quietly stopped advancing until a freshness threshold
 * tripped weeks later.
 */
export function kindsWithNothingVerified<K extends string>(
  listed: ReadonlyArray<{ kind: K }>,
  verified: ReadonlyArray<{ kind: K }>,
): K[] {
  const survived = new Set(verified.map((r) => r.kind));
  return [...new Set(listed.map((r) => r.kind))].filter((k) => !survived.has(k));
}
