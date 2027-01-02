/**
 * Everything that differs between the Manufacturing and Services Wayback
 * importers. The importers themselves (wayback-headline.ts,
 * wayback-subindices.ts, wayback-industries.ts) take one of these and contain
 * no sector names.
 */

/** A subindex: the key it is stored under, and the name ISM writes. */
export interface SubindexSpec {
  key: string;
  name: string;
}

export interface SectorConfig {
  label: "Manufacturing" | "Services";

  headline: {
    /** In data/, like every `file` below. */
    file: string;
    cdxCacheFile: string;
    id: string;
    title: string;
    source: string;
    /** What the value is called in the log. */
    valueLabel: string;
    /** Path segment of the monthly pages on ismworld.org: /pmi/{month}/. */
    urlSlug: string;
    /** The single rotating page ISM used until about 2018. */
    legacyUrl: string;
    /** Capture group 1 is the headline value. */
    valueRe: RegExp;
    npmScript: string;
  };

  subindices: {
    file: string;
    id: string;
    title: string;
    source: string;
    /** In the order they are stored in each row. */
    names: readonly SubindexSpec[];
  };

  industries: {
    file: string;
    id: string;
    title: string;
    source: string;
    /** Holds the canonical 18-industry vocabulary. */
    sectorsFile: string;
    /** See makeNormalizer() in industry-lists.ts. */
    aliases: Readonly<Record<string, string>>;
  };
}

/*
 * The two `valueRe` patterns share one subtlety: `registered\s+[^.0-9]{0,40}?`
 * rather than `registered\s+(?:an\s+)?`. ISM often writes "registered an
 * all-time high of 63.7 percent". Requiring the number to follow "registered"
 * immediately made March 2021 Services fail to match, so the search fell
 * through to the next sentence — "the previous high was in October 2018, when
 * the Services PMI registered 60.9 percent" — and stored a 2018 value as March
 * 2021. `[^.0-9]` keeps the qualifier inside one sentence.
 */

export const MANUFACTURING: SectorConfig = {
  label: "Manufacturing",
  headline: {
    file: "pmi-wayback.json",
    cdxCacheFile: ".wayback-cdx-cache.json",
    id: "PMI-WAYBACK",
    title: "ISM Manufacturing PMI Composite (Wayback archive of primary releases)",
    source:
      "Wayback Machine archive of ISM monthly Manufacturing Report on Business pages — values originate with ISM",
    valueLabel: "PMI",
    urlSlug: "pmi",
    legacyUrl: "http://www.ism.ws/ISMReport/MfgROB.cfm",
    valueRe: /PMI[^.]{0,300}?registered\s+[^.0-9]{0,40}?([0-9]{1,3}(?:\.[0-9])?)\s*percent/i,
    npmScript: "import-wayback",
  },
  subindices: {
    file: "pmi-subindices-wayback.json",
    id: "PMI-SUBINDICES-WAYBACK",
    title: "ISM Manufacturing PMI Composite + 5 subindices (Wayback archive of primary releases)",
    source:
      "Wayback Machine archive of ISM monthly Manufacturing Report on Business pages — composite and the five subindices (New Orders, Production, Employment, Supplier Deliveries, Inventories) extracted from the same paragraphs",
    names: [
      { key: "newOrders", name: "New Orders" },
      { key: "production", name: "Production" },
      { key: "employment", name: "Employment" },
      { key: "supplierDeliveries", name: "Supplier Deliveries" },
      { key: "inventories", name: "Inventories" },
    ],
  },
  industries: {
    file: "industry-monthly-wayback.json",
    id: "INDUSTRY-MONTHLY-WAYBACK",
    title: "ISM Manufacturing — per-month industry growth/contraction lists (Wayback archive)",
    source:
      "Wayback Machine archive of ISM monthly Manufacturing Report on Business pages — overall PMI growth/contraction lists, normalized against the 18-industry canonical names from data/sectors.json",
    sectorsFile: "sectors.json",
    aliases: {
      foodbeveragetobaccoproducts: "Food, Beverage & Tobacco",
      apparelleatherandalliedproducts: "Apparel, Leather & Allied Products",
    },
  },
};

/**
 * Two differences matter beyond the names. The releases lead sometimes with
 * "Services PMI registered …" and sometimes with "NMI registered …"
 * (terminology diverged across the 2020 rename), so `valueRe` takes either.
 * And there are four headline subindices, not five: Business Activity replaces
 * Production, and Inventories is reported but is not part of the composite.
 */
export const SERVICES: SectorConfig = {
  label: "Services",
  headline: {
    file: "nmi-wayback.json",
    cdxCacheFile: ".wayback-nmi-cdx-cache.json",
    id: "NMI-WAYBACK",
    title: "ISM Services PMI / NMI Composite (Wayback archive of primary releases)",
    source:
      "Wayback Machine archive of ISM monthly Services Report on Business pages — values originate with ISM",
    valueLabel: "NMI",
    urlSlug: "services",
    legacyUrl: "http://www.ism.ws/ISMReport/NonMfgROB.cfm",
    valueRe:
      /(?:Services\s+PMI|NMI)[®\s]*[^.]{0,300}?registered\s+[^.0-9]{0,40}?([0-9]{1,3}(?:\.[0-9])?)\s*percent/i,
    npmScript: "import-wayback-nmi",
  },
  subindices: {
    file: "nmi-subindices-wayback.json",
    id: "NMI-SUBINDICES-WAYBACK",
    title:
      "ISM Services PMI Composite + 4 headline subindices (Wayback archive of primary releases)",
    source:
      "Wayback Machine archive of ISM monthly Services Report on Business pages — composite and the four headline subindices (Business Activity, New Orders, Employment, Supplier Deliveries) extracted from the same paragraphs",
    names: [
      { key: "businessActivity", name: "Business Activity" },
      { key: "newOrders", name: "New Orders" },
      { key: "employment", name: "Employment" },
      { key: "supplierDeliveries", name: "Supplier Deliveries" },
    ],
  },
  industries: {
    file: "services-industry-monthly-wayback.json",
    id: "SERVICES-INDUSTRY-MONTHLY-WAYBACK",
    title: "ISM Services — per-month industry growth/contraction lists (Wayback archive)",
    source:
      "Wayback Machine archive of ISM monthly Services Report on Business pages — overall NMI / Services PMI growth/contraction lists, normalized against the 18-industry canonical names from data/sectors-services.json",
    sectorsFile: "sectors-services.json",
    // ISM already writes these names in their canonical form.
    aliases: {},
  },
};
