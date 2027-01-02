import { describe, expect, it } from "vitest";
import { httpsUrlSchema, isoDateSchema, monthStartSchema } from "./primitives";
import { industryMonthlyFileSchema, industryMonthlyRowSchema } from "./schemas";

// sourceUrl values are written by scrapers reading untrusted HTML and end up
// as hrefs, so the citation-host allowlist is the XSS guard for that data.
const row = (sourceUrl: string) =>
  industryMonthlyRowSchema.safeParse({ date: "2024-01-01", growing: [], contracting: [], sourceUrl });

describe("sourceUrl validation", () => {
  it("accepts https URLs on citation hosts and their subdomains", () => {
    expect(row("https://web.archive.org/web/2024/https://www.ismworld.org/").success).toBe(true);
    expect(row("https://www.nber.org/research/business-cycle-dating").success).toBe(true);
    expect(row("https://fred.stlouisfed.org/series/INDPRO").success).toBe(true);
  });

  it("rejects script and data URLs", () => {
    expect(row("javascript:alert(1)").success).toBe(false);
    expect(row("data:text/html,<script>alert(1)</script>").success).toBe(false);
  });

  it("rejects plain http and hosts outside the allowlist", () => {
    expect(row("http://web.archive.org/web/2024/x").success).toBe(false);
    expect(row("https://example.com/").success).toBe(false);
  });

  it("rejects lookalike hosts", () => {
    expect(row("https://nber.org.evil.com/").success).toBe(false);
    expect(row("https://notnber.org/").success).toBe(false);
  });
});

describe("httpsUrlSchema", () => {
  // For hand-written links, which may go to any site but still become hrefs.
  it("accepts https on any host and nothing else", () => {
    expect(httpsUrlSchema.safeParse("https://example.com/a").success).toBe(true);
    for (const bad of ["http://example.com/", "javascript:alert(1)", "data:text/html,x", "/a", ""]) {
      expect(httpsUrlSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("date schemas", () => {
  it("monthStartSchema accepts the first of a real month only", () => {
    for (const good of ["1948-01-01", "2026-09-01", "2026-12-01"]) {
      expect(monthStartSchema.safeParse(good).success, good).toBe(true);
    }
    for (const bad of ["2026-00-01", "2026-13-01", "2026-99-01", "2026-09-02", "2026-9-01"]) {
      expect(monthStartSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("isoDateSchema accepts real calendar dates only", () => {
    expect(isoDateSchema.safeParse("2028-02-29").success).toBe(true);
    for (const bad of ["2027-02-29", "2026-13-01", "2026-09-31", "2026-09"]) {
      expect(isoDateSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("industryMonthlyFileSchema", () => {
  const industries = Array.from({ length: 18 }, (_, i) => `Industry ${i + 1}`);
  const file = (growing: string[], contracting: string[]) => ({
    id: "X",
    title: "x",
    source: "x",
    provenance: "wayback-archive",
    lastVerifiedAt: "2026-12-30",
    industries,
    observations: [
      { date: "2026-09-01", growing, contracting, sourceUrl: "https://web.archive.org/web/x" },
    ],
  });

  it("rejects a name that is not in the file's own list, and says which", () => {
    expect(industryMonthlyFileSchema.safeParse(file(["Industry 1"], ["Industry 2"])).success).toBe(true);
    for (const bad of [file(["Industry 19"], []), file([], ["Industry 19"])]) {
      const result = industryMonthlyFileSchema.safeParse(bad);
      expect(result.error?.issues.map((i) => i.message)).toEqual([
        '2026-09-01: "Industry 19" is not one of the file\'s industries',
      ]);
    }
  });
});
