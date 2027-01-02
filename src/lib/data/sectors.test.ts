import { describe, expect, it } from "vitest";
import industryMonthly from "../../../data/industry-monthly-wayback.json";
import servicesIndustryMonthly from "../../../data/services-industry-monthly-wayback.json";
import {
  loadSectors,
  loadSectorsServices,
  scorePandemicIndustries,
  sectorCellSchema,
} from "./sectors";

const cell = {
  industry: "Construction",
  regime: "pandemic-reshoring",
  narrative: "x",
};

describe("sectorCellSchema", () => {
  it("accepts a scored cell and a no-data cell", () => {
    expect(sectorCellSchema.safeParse({ ...cell, score: 0, provenance: "hand-estimate" }).success).toBe(true);
    expect(sectorCellSchema.safeParse({ ...cell, score: null, provenance: "no-data" }).success).toBe(true);
  });

  it("rejects a score of 0 standing in for no data, and the reverse", () => {
    // The Services scaffold shipped exactly this: 0 / "hand-estimate" in cells
    // nobody had researched, drawn as a measured neutral "+0".
    expect(sectorCellSchema.safeParse({ ...cell, score: 0, provenance: "no-data" }).success).toBe(false);
    expect(sectorCellSchema.safeParse({ ...cell, score: null, provenance: "hand-estimate" }).success).toBe(false);
  });
});

describe("sectorCellSchema — sourceUrl", () => {
  const withUrl = (sourceUrl: string) =>
    sectorCellSchema.safeParse({ ...cell, score: 0, provenance: "ism-licensed", sourceUrl }).success;

  it("accepts a citation host and rejects anything that could run as script", () => {
    expect(withUrl("https://www.ismworld.org/report/")).toBe(true);
    expect(withUrl("javascript:alert(1)")).toBe(false);
    expect(withUrl("data:text/html,x")).toBe(false);
  });
});

describe("scorePandemicIndustries", () => {
  /** `pattern` is one letter per month from `start`: g(rew), c(ontracted), -. */
  const score = (pattern: string, start = { year: 2020, month: 1 }) =>
    scorePandemicIndustries({
      industries: ["Machinery"],
      observations: [...pattern].map((p, i) => ({
        date: new Date(Date.UTC(start.year, start.month - 1 + i, 1)).toISOString().slice(0, 10),
        growing: p === "g" ? ["Machinery"] : [],
        contracting: p === "c" ? ["Machinery"] : [],
        sourceUrl: "",
      })),
    }).get("Machinery");

  it.each([
    ["gggggg", 100],
    ["cccccc", -100],
    ["gggccc", 0],
    ["ggggcc", 33],
    ["ccccgg", -33],
  ])("maps growth share to -100…+100: %s → %i", (pattern, expected) => {
    expect(score(pattern)?.score).toBe(expected);
  });

  it("leaves out months that list the industry neither way", () => {
    expect(score("gg--gg-ccc")).toEqual({ growMonths: 4, classifiedMonths: 7, score: 14 });
  });

  it("gives no score on fewer than six classified months", () => {
    expect(score("ggggg-----")).toBeUndefined();
  });

  it("starts at December 2019", () => {
    // Nov 2019 contracts and is ignored; Dec 2019 is the first that counts.
    expect(score("cgggggg", { year: 2019, month: 11 })).toEqual({
      growMonths: 6,
      classifiedMonths: 6,
      score: 100,
    });
  });
});

describe.each([
  ["Manufacturing", loadSectors(), industryMonthly],
  ["Services", loadSectorsServices(), servicesIndustryMonthly],
])("%s heatmap overlay", (_name, file, monthly) => {
  const pandemic = file.cells.filter((c) => c.regime === "pandemic-reshoring");

  it("computes all 18 Pandemic-regime cells from the monthly lists", () => {
    // A name that differs between the two files would not fail anywhere else:
    // its cell would just keep the value in the sector file.
    expect(monthly.industries).toEqual(file.industries);
    expect(pandemic.map((c) => c.industry).sort()).toEqual([...file.industries].sort());
    const scores = scorePandemicIndustries(monthly);
    for (const c of pandemic) {
      expect(c.provenance, c.industry).toBe("wayback-archive");
      expect(c.score, c.industry).toBe(scores.get(c.industry)!.score);
    }
  });

  it("leaves every other regime alone", () => {
    for (const c of file.cells.filter((c) => c.regime !== "pandemic-reshoring")) {
      expect(c.provenance, `${c.industry} / ${c.regime}`).not.toBe("wayback-archive");
    }
  });
});

describe("loadSectorsServices", () => {
  const { cells } = loadSectorsServices();

  it("scores only Pandemic-regime cells, all from the Wayback archive", () => {
    const scored = cells.filter((c) => c.score !== null);
    expect(scored.length).toBeGreaterThan(0);
    for (const c of scored) {
      expect(c.regime).toBe("pandemic-reshoring");
      expect(c.provenance).toBe("wayback-archive");
      expect(c.sourceUrl).toBeTruthy();
    }
  });

  it("leaves every other cell as no data, never as an estimate", () => {
    for (const c of cells.filter((c) => c.score === null)) {
      expect(c.provenance).toBe("no-data");
    }
    expect(cells.some((c) => c.provenance === "hand-estimate")).toBe(false);
  });
});

describe("loadSectors", () => {
  it("has a score in every Manufacturing cell", () => {
    expect(loadSectors().cells.every((c) => c.score !== null)).toBe(true);
  });
});
