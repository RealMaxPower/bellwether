import { describe, expect, it } from "vitest";
import { loadPolicies } from "./load-policies";
import { policyFrontmatterSchema } from "./policy-schema";

describe("loadPolicies", () => {
  it("returns at least 5 policies", () => {
    expect(loadPolicies().length).toBeGreaterThanOrEqual(5);
  });

  it("every policy has at least 2 interpretations from different schools", () => {
    for (const p of loadPolicies()) {
      expect(p.interpretations.length).toBeGreaterThanOrEqual(2);
      const schools = new Set(p.interpretations.map((i) => i.school));
      expect(schools.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("every policy has at least 2 sources", () => {
    // The number data/CONTRIBUTING.md asks for.
    for (const p of loadPolicies()) {
      expect(p.sources.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("policies are sorted by start date", () => {
    const ps = loadPolicies();
    for (let i = 1; i < ps.length; i += 1) {
      expect(ps[i]!.startDate >= ps[i - 1]!.startDate).toBe(true);
    }
  });
});

// /about-the-data makes these promises to readers in the schema's name.
describe("policyFrontmatterSchema", () => {
  const valid = loadPolicies()[0]!;
  const accepts = (change: Record<string, unknown>) =>
    policyFrontmatterSchema.safeParse({ ...valid, ...change }).success;

  it("requires a verification date", () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ verifiedAt: undefined })).toBe(false);
    expect(accepts({ verifiedAt: "2026-13-01" })).toBe(false);
  });

  it("requires at least one primary source", () => {
    const source = { label: "x", url: "https://example.com/" };
    expect(accepts({ sources: [] })).toBe(false);
    expect(accepts({ sources: [source, { ...source, kind: "secondary" }] })).toBe(false);
    expect(accepts({ sources: [{ ...source, kind: "primary" }] })).toBe(true);
  });

  it("rejects a source link that is not https", () => {
    for (const url of ["javascript:alert(1)", "data:text/html,x", "http://example.com/"]) {
      expect(accepts({ sources: [{ label: "x", url, kind: "primary" }] }), url).toBe(false);
    }
  });
});
