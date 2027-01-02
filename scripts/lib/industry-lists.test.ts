import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { extractOverallLists, makeNormalizer, pageText } from "./industry-lists";
import { MANUFACTURING, SERVICES, type SectorConfig } from "./wayback-sectors";

/**
 * Every wording ISM is known to have used for the overall growth and
 * contraction lists. A wording the parser misses does not error: the list
 * comes back empty and the heatmap reads the month as a boom, so each one
 * that has ever been missed is pinned here.
 */

const canonical = (sector: SectorConfig) =>
  (
    JSON.parse(
      readFileSync(join(process.cwd(), "data", sector.industries.sectorsFile), "utf8"),
    ) as { industries: string[] }
  ).industries;

const normalizers = {
  mfg: makeNormalizer(canonical(MANUFACTURING), MANUFACTURING.industries.aliases),
  services: makeNormalizer(canonical(SERVICES), SERVICES.industries.aliases),
};

const parse = (text: string, month: string, sector: keyof typeof normalizers = "mfg") =>
  extractOverallLists(text, month, normalizers[sector]);

const GROWTH_MAY = "The two industries reporting growth in May are: Machinery; and Wood Products.";

describe("extractOverallLists — growth wordings", () => {
  it.each([
    [
      "colon after 'in the following order'",
      "Of the 18 manufacturing industries, two reported growth in May, in the following order: Machinery; and Wood Products.",
    ],
    [
      "'that reported … are:'",
      "The two industries that reported growth in May are: Machinery; and Wood Products.",
    ],
    [
      "'— listed in order — are:'",
      "The two manufacturing industries reporting growth in May — listed in order — are: Machinery; and Wood Products.",
    ],
    [
      "'in order are:' with no dashes",
      "The two industries reporting growth in May in order are: Machinery; and Wood Products.",
    ],
    [
      "'in the month of'",
      "The two industries reporting growth in the month of May are: Machinery; and Wood Products.",
    ],
    ["two names joined by 'and' alone", "The two industries reporting growth in May are Machinery and Wood Products."],
  ])("%s", (_name, text) => {
    expect(parse(text, "May")).toEqual({
      growing: ["Machinery", "Wood Products"],
      contracting: [],
      unknown: [],
    });
  });

  it("reads a month in which only one industry grew", () => {
    expect(parse("The only industry reporting growth in May is Primary Metals.", "May").growing).toEqual([
      "Primary Metals",
    ]);
  });

  it.each(["services", "non-manufacturing", "NMI"])("accepts '%s industries'", (kind) => {
    const text = `The two ${kind} industries reporting growth in May are: Mining; and Utilities.`;
    expect(parse(text, "May", "services").growing).toEqual(["Mining", "Utilities"]);
  });
});

describe("extractOverallLists — contraction wordings", () => {
  const contracting = (sentence: string) => parse(`${GROWTH_MAY} ${sentence}`, "May").contracting;

  it.each([
    [
      "plain plural",
      "The two industries reporting contraction in May are: Paper Products; and Textile Mills.",
    ],
    [
      // From 2022-03. Requiring "in {Month}" directly parsed no contracting
      // Services industry for 51 months.
      "'a contraction in the month of'",
      "The two industries reporting a contraction in the month of May are: Paper Products; and Textile Mills.",
    ],
    [
      "the pre-2015 'a decrease'",
      "The two industries reporting a decrease in May are: Paper Products; and Textile Mills.",
    ],
    [
      "verbless, present tense, no month",
      "The two industries in contraction are: Paper Products; and Textile Mills.",
    ],
    [
      "verbless, past tense, no month",
      "The two industries in contraction were: Paper Products; and Textile Mills.",
    ],
  ])("%s", (_name, sentence) => {
    expect(contracting(sentence)).toEqual(["Paper Products", "Textile Mills"]);
  });

  it.each([
    ["singular", "The only industry reporting contraction in May is Chemical Products."],
    [
      "singular, 'in the month of'",
      "The only industry reporting a contraction in the month of May is Chemical Products.",
    ],
    ["singular, 'that reported'", "The only industry that reported contraction in May is Chemical Products."],
    ["singular, past tense", "The only industry reporting contraction in May was Chemical Products."],
    ["verbless singular, present tense", "The only industry in contraction is Chemical Products."],
    // July 2026: accepting only are/is read the month as 15 of 15 growing.
    ["verbless singular, past tense", "The only industry in contraction was Chemical Products."],
  ])("%s", (_name, sentence) => {
    expect(contracting(sentence)).toEqual(["Chemical Products"]);
  });

  it("keeps the commas inside an industry's own name", () => {
    expect(
      contracting(
        "The two industries reporting contraction in May are: Apparel, Leather & Allied Products; and Food, Beverage & Tobacco Products.",
      ),
    ).toEqual(["Apparel, Leather & Allied Products", "Food, Beverage & Tobacco"]);
  });
});

describe("extractOverallLists — text that must not be read as the overall list", () => {
  it("does not run from a short sentence into the respondents section", () => {
    // A lead-in allowed to cross "." finds the "ARE" in this heading and
    // captures the quote after it.
    const text =
      "No industries reported contraction in May. WHAT RESPONDENTS ARE SAYING Orders have slowed.";
    expect(parse(`${GROWTH_MAY} ${text}`, "May")).toEqual({
      growing: ["Machinery", "Wood Products"],
      contracting: [],
      unknown: [],
    });
  });

  it("ignores a list that names its subindex", () => {
    const text =
      "The two industries reporting a decrease in new orders in May are: Paper Products; and Textile Mills.";
    expect(parse(`${GROWTH_MAY} ${text}`, "May").contracting).toEqual([]);
  });

  it("ignores a subindex list that does not, by its distance from the growth list", () => {
    // Under a "Production" heading ISM drops the subindex name. Eight months
    // listed an industry as both growing and contracting because of this.
    const decoy =
      "The two industries reporting a decrease in May, in the following order, are: Machinery; and Textile Mills.";
    const between = "Production output held steady. ".repeat(60);
    expect(parse(`${GROWTH_MAY} ${between} ${decoy}`, "May").contracting).toEqual([]);
  });

  it("takes the first wording that matches instead of adding them together", () => {
    const text =
      "The only industry reporting contraction in May is Textile Mills. " +
      "The only industry in contraction was Paper Products.";
    expect(parse(`${GROWTH_MAY} ${text}`, "May").contracting).toEqual(["Textile Mills"]);
  });

  it("ignores another month's list", () => {
    expect(parse(GROWTH_MAY, "June")).toEqual({ growing: [], contracting: [], unknown: [] });
  });

  it("reports a name it does not know instead of dropping it", () => {
    const text = "The two industries reporting growth in May are: Machinery; and Space Mining.";
    expect(parse(text, "May")).toMatchObject({ growing: ["Machinery"], unknown: ["Space Mining"] });
  });
});

describe("makeNormalizer", () => {
  it.each(["mfg", "services"] as const)("maps every canonical %s name to itself", (sector) => {
    const names = canonical(sector === "mfg" ? MANUFACTURING : SERVICES);
    for (const name of names) expect(normalizers[sector](name)).toBe(name);
  });

  it("maps names ISM lengthens or shortens", () => {
    expect(normalizers.mfg("Food, Beverage & Tobacco Products")).toBe("Food, Beverage & Tobacco");
    expect(normalizers.mfg("Apparel, Leather and Allied Products")).toBe(
      "Apparel, Leather & Allied Products",
    );
    expect(normalizers.mfg("Printing & Related")).toBe("Printing & Related Support Activities");
    expect(normalizers.mfg("Wood")).toBe("Wood Products");
  });

  it.each(["", "—", "18", "&", "a", "Pr", "Mac"])(
    "does not match %j to whichever industry it happens to prefix",
    (scrap) => {
      // "x".startsWith("") is true, so a scrap with no letters used to come
      // back as the first industry on the list.
      expect(normalizers.mfg(scrap)).toBeNull();
      expect(normalizers.services(scrap)).toBeNull();
    },
  );

  it("never offers a prefix that two industries share", () => {
    for (const sector of [MANUFACTURING, SERVICES]) {
      const starts = canonical(sector).map((n) => n.toLowerCase().replace(/[^a-z]/g, "").slice(0, 4));
      expect(new Set(starts).size).toBe(starts.length);
    }
  });
});

describe("pageText", () => {
  it("drops tags, decodes the entities ISM uses and collapses whitespace", () => {
    expect(pageText("<p>Food,&nbsp;Beverage &amp;\n Tobacco</p> &mdash; &#8217;26")).toBe(
      " Food, Beverage & Tobacco — '26",
    );
  });

  it("decodes &amp; last, so an escaped entity stays escaped", () => {
    expect(pageText("&amp;nbsp;")).toBe("&nbsp;");
  });
});
