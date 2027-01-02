import { describe, expect, it } from "vitest";
import { loadSectors, loadSectorsServices, sectorCellSchema } from "./sectors";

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
