import { describe, expect, it } from "vitest";
import { addMonths, revealEnd, scenarioSchema, scenarios } from "./scenarios";

describe("addMonths", () => {
  it("adds whole years", () => {
    expect(addMonths("1979-08-01", 36)).toBe("1982-08-01");
  });

  it("carries across a year boundary", () => {
    expect(addMonths("2018-12-01", 1)).toBe("2019-01-01");
    expect(addMonths("2018-12-01", 13)).toBe("2020-01-01");
  });

  it("returns the same month for zero", () => {
    expect(addMonths("2008-09-01", 0)).toBe("2008-09-01");
  });
});

describe("revealEnd", () => {
  it("is three years after each scenario's decision", () => {
    for (const s of scenarios) {
      const end = revealEnd(s);
      expect(end).toMatch(/^\d{4}-\d{2}-01$/);
      expect(Number(end.slice(0, 4)) - Number(s.decisionDate.slice(0, 4))).toBe(3);
      expect(end.slice(4)).toBe(s.decisionDate.slice(4));
    }
  });

  it("is after the data cutoff, so locking in always reveals something", () => {
    for (const s of scenarios) expect(revealEnd(s) > s.dataCutoff).toBe(true);
  });
});

describe("scenarios", () => {
  // The only place the schema is applied: see the note on scenarioSchema.
  it("all satisfy the scenario schema", () => {
    for (const s of scenarios) expect(() => scenarioSchema.parse(s)).not.toThrow();
  });

  it("have unique ids, which are their URLs", () => {
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
  });
});
