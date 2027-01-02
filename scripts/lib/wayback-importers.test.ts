import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createWaybackClient, type RunContext } from "./wayback";
import { filterToReleaseWindow, importHeadline, monthRange } from "./wayback-headline";
import { importIndustries } from "./wayback-industries";
import { MANUFACTURING, SERVICES, type SectorConfig } from "./wayback-sectors";
import { importSubindices } from "./wayback-subindices";

/**
 * The three importers end to end: a temporary data directory, a fake fetch
 * and no waiting. Nothing here can reach archive.org.
 */

const INDUSTRIES = ["Machinery", "Paper Products", "Textile Mills", "Wood Products"];
const NOW = new Date("2027-01-05T14:00:00Z");

let dataDir: string;
let log: string[];

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "bellwether-wayback-"));
  log = [];
  for (const method of ["log", "warn", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((line: string) => void log.push(line));
  }
  vi.stubEnv("GITHUB_ACTIONS", "");
});
afterEach(() => {
  rmSync(dataDir, { recursive: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const write = (file: string, json: unknown) =>
  writeFileSync(join(dataDir, file), JSON.stringify(json));
const read = (file: string) =>
  JSON.parse(readFileSync(join(dataDir, file), "utf8")) as {
    [key: string]: unknown;
    observations: Record<string, unknown>[];
  };

/** `serve` answers a URL; a number is a status code. */
function context(serve: (url: string) => string | number, argv: string[] = []) {
  const requested: string[] = [];
  const ctx: RunContext = {
    dataDir,
    argv,
    now: () => NOW,
    client: createWaybackClient({
      maxRetries: 2,
      sleep: async () => {},
      fetch: async (input) => {
        const url = String(input);
        requested.push(url);
        const reply = serve(url);
        return typeof reply === "number"
          ? new Response("", { status: reply })
          : new Response(reply);
      },
    }),
  };
  return { ctx, requested };
}

const url = (timestamp: string, month: string, slug = "pmi") =>
  `https://web.archive.org/web/${timestamp}/https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/${slug}/${month}/`;

const STUB = '<title></title><div class="g-recaptcha"></div>';
const report = (title: string, body: string) =>
  `<html><head><title>${title}</title></head><body>${body}${"<p>More of the report.</p>".repeat(200)}</body></html>`;

describe("importHeadline", () => {
  /** Captures for November and October 2026; every other query is empty. */
  function archive(captures: Record<string, string[]>, page: (url: string) => string | number) {
    return (u: string) => {
      if (!u.includes("/cdx/search/cdx")) return page(u);
      const target = new URL(u).searchParams.get("url")!;
      const month = Object.keys(captures).find((m) => target.endsWith(`ism-pmi-reports/pmi/${m}/`));
      if (!month) return "[]";
      return JSON.stringify([
        ["urlkey", "timestamp", "original"],
        ...captures[month]!.map((t) => ["k", t, url(t, month).split(`${t}/`)[1]]),
      ]);
    };
  }
  const november = report("November", "The November 2026 Manufacturing PMI registered 46.6 percent.");

  it("takes the earliest capture that is the right month's report", async () => {
    write("pmi-wayback.json", {
      observations: [{ date: "2026-10-01", value: 49.1, sourceUrl: "kept" }],
    });
    const pages: Record<string, string> = {
      [url("20261202000000", "november")]: STUB,
      [url("20261203000000", "november")]: november.replace("2026", "2025"),
      [url("20261204000000", "november")]: november,
      [url("20261205000000", "november")]: november.replace("46.6", "46.7"),
    };
    const { ctx, requested } = context(
      archive(
        { november: ["20261202000000", "20261203000000", "20261204000000", "20261205000000"] },
        (u) => pages[u]!,
      ),
      ["2026-10", "2026-11"],
    );

    expect(await importHeadline(MANUFACTURING, ctx)).toBe(0);
    expect(read("pmi-wayback.json")).toEqual({
      id: "PMI-WAYBACK",
      title: MANUFACTURING.headline.title,
      source: MANUFACTURING.headline.source,
      units: "Index",
      provenance: "wayback-archive",
      lastVerifiedAt: "2027-01-05",
      observations: [
        { date: "2026-10-01", value: 49.1, sourceUrl: "kept" },
        { date: "2026-11-01", value: 46.6, sourceUrl: url("20261204000000", "november") },
      ],
    });
    // 25 index queries, and no page after the one that matched.
    expect(requested).toHaveLength(25 + 3);
  });

  /** One November capture, one reply for it: what does the run call the miss? */
  async function missFor(reply: string | number) {
    const { ctx } = context(
      archive({ november: ["20261202000000"] }, () => reply),
      ["2026-11", "2026-11"],
    );
    await importHeadline(MANUFACTURING, ctx);
    expect(read("pmi-wayback.json").observations).toEqual([]);
    return log.join("\n");
  }

  it("calls a failed fetch a failed fetch", async () => {
    const out = await missFor(503);
    expect(out).toContain("1 month(s) not fetched — archive.org did not serve the page");
    expect(out).toContain("2026-11: 1 candidate(s): 1 not fetched (HTTP 503)");
    expect(out).not.toContain("not parsed");
  });

  it("calls a reCAPTCHA stub an unusable capture", async () => {
    const out = await missFor(STUB);
    expect(out).toContain("1 month(s) without a usable capture yet");
    expect(out).toContain("1 were reCAPTCHA stubs");
    expect(out).not.toContain("not parsed");
  });

  it("calls the right report with no readable value a parse miss", async () => {
    const out = await missFor(report("November", "The November 2026 PMI came in at 46.6 percent."));
    expect(out).toContain("1 month(s) fetched but not parsed");
    expect(out).toContain("1 had this month's report but no value matched");
  });

  it("stops when refused, fails the run, and leaves the index file alone", async () => {
    const before = { version: 2, builtAt: 1, modernByMonth: {}, legacy: [] };
    write(".wayback-cdx-cache.json", before);
    const { ctx, requested } = context(() => 429);

    expect(await importHeadline(MANUFACTURING, ctx)).toBe(1);
    expect(requested).toHaveLength(3);
    expect(read(".wayback-cdx-cache.json")).toEqual(before);
    expect(log.join("\n")).toContain("stopped early because archive.org refused 3 requests in a row");
  });

  it("tries the newest month first and passes if it got in before a refusal", async () => {
    // Otherwise the subindex importer, next in the same workflow step, would
    // not run and the two files would end on different months.
    const { ctx } = context(
      archive({ november: ["20261202000000"], october: ["20261104000000"] }, (u) =>
        u.includes("november") ? november : 429,
      ),
      ["2026-10", "2026-11"],
    );
    expect(await importHeadline(MANUFACTURING, ctx)).toBe(0);
    expect(read("pmi-wayback.json").observations.map((o) => o.date)).toEqual(["2026-11-01"]);
    expect(log.join("\n")).toContain("stopped early because archive.org refused");
  });

  it("works from the previous index when the index is down", async () => {
    write(".wayback-cdx-cache.json", {
      version: 2,
      builtAt: 1,
      modernByMonth: {
        november: [
          { timestamp: "20261202000000", original: url("x", "november").split("/x/")[1] },
        ],
      },
      legacy: [],
    });
    const { ctx } = context((u) => (u.includes("/cdx/") ? 503 : november), ["2026-11", "2026-11"]);
    expect(await importHeadline(MANUFACTURING, ctx)).toBe(0);
    expect(read("pmi-wayback.json").observations).toHaveLength(1);
  });
});

describe("importSubindices", () => {
  const sentence = (name: string, value: number) =>
    `<p>The ${name} Index registered ${value} percent.</p>`;

  it.each<[SectorConfig, string]>([
    [MANUFACTURING, "date composite newOrders production employment supplierDeliveries inventories sourceUrl"],
    [SERVICES, "date composite businessActivity newOrders employment supplierDeliveries sourceUrl"],
  ])("writes one row per page, with $label's own components in order", async (sector, keys) => {
    write(sector.headline.file, {
      observations: [{ date: "2026-11-01", value: 50, sourceUrl: "https://a.test/" }],
    });
    const page = sector.subindices.names.map((s, i) => sentence(s.name, 48 + i)).join("");
    const { ctx } = context(() => page);
    expect(await importSubindices(sector, ctx)).toBe(0);
    const [row] = read(sector.subindices.file).observations;
    expect(Object.keys(row!).join(" ")).toBe(keys);
    expect(Object.values(row!).slice(1, 4)).toEqual([50, 48, 49]);
  });

  it("drops a month with a component missing, and names it", async () => {
    write("nmi-wayback.json", {
      observations: [{ date: "2026-11-01", value: 50, sourceUrl: "https://a.test/" }],
    });
    const { ctx } = context(() => report("November", sentence("New Orders", 50)));
    await importSubindices(SERVICES, ctx);
    expect(read("nmi-subindices-wayback.json").observations).toEqual([]);
    expect(log.join("\n")).toContain("missing businessActivity,employment,supplierDeliveries");
  });
});

describe("importIndustries", () => {
  const growth =
    "The two industries reporting growth in November are: Machinery; and Wood Products.";

  async function run(pmi: number, body: string) {
    write("pmi-wayback.json", {
      observations: [{ date: "2026-11-01", value: pmi, sourceUrl: "https://a.test/" }],
    });
    write("sectors.json", { industries: INDUSTRIES });
    const { ctx } = context(() => report("November", body));
    const code = await importIndustries(MANUFACTURING, ctx);
    return { code, rows: read("industry-monthly-wayback.json").observations };
  }

  it("stores both lists", async () => {
    const { rows } = await run(
      46.6,
      `${growth} The only industry in contraction was Textile Mills.`,
    );
    expect(rows).toEqual([
      {
        date: "2026-11-01",
        growing: ["Machinery", "Wood Products"],
        contracting: ["Textile Mills"],
        sourceUrl: "https://a.test/",
      },
    ]);
  });

  it("refuses an empty contraction list when the headline is not strong enough for one", async () => {
    // ISM rewording the sentence again. Stored, the row would score every
    // listed industry as a boom; left out, the month is retried next run.
    const { code, rows } = await run(46.6, `${growth} Paper Products and Textile Mills shrank.`);
    expect(rows).toEqual([]);
    expect(code).toBe(0);
    expect(log.join("\n")).toContain("no contracting industries found, but the headline is only 46.6");
  });

  it("accepts one in a strong month", async () => {
    expect((await run(61.1, growth)).rows).toHaveLength(1);
  });

  it("re-extracts stored rows from --rebuild-from on", async () => {
    write("pmi-wayback.json", {
      observations: [
        { date: "2026-10-01", value: 60, sourceUrl: "https://a.test/" },
        { date: "2026-11-01", value: 60, sourceUrl: "https://b.test/" },
      ],
    });
    write("sectors.json", { industries: INDUSTRIES });
    write("industry-monthly-wayback.json", {
      observations: ["2026-10-01", "2026-11-01"].map((date) => ({
        date,
        growing: ["Machinery"],
        contracting: [],
        sourceUrl: "old",
      })),
    });
    const { ctx, requested } = context(
      () => report("November", growth),
      ["--rebuild-from=2026-11-01"],
    );
    await importIndustries(MANUFACTURING, ctx);
    expect(requested).toEqual(["https://b.test/"]);
    expect(read("industry-monthly-wayback.json").observations).toMatchObject([
      { date: "2026-10-01", sourceUrl: "old" },
      { date: "2026-11-01", growing: ["Machinery", "Wood Products"], sourceUrl: "https://b.test/" },
    ]);
  });
});

describe("months and release windows", () => {
  it("lists every month across a year end", () => {
    expect(monthRange("2026-11", "2027-01")).toEqual([
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
    ]);
    expect(() => monthRange("2026-13", "2027-01")).toThrow("expected YYYY-MM");
  });

  it("opens when the report is published and closes when the next edition replaces it", () => {
    const days = ["20261130", "20261201", "20271115", "20271116"];
    const rows = days.map((d) => ({ timestamp: `${d}000000`, original: "x" }));
    const inWindow = filterToReleaseWindow(rows, { year: 2026, month: 11 });
    expect(inWindow.map((r) => r.timestamp.slice(0, 8))).toEqual(["20261201", "20271115"]);

    const december = ["20261231", "20270101", "20271215", "20271216"];
    const decRows = december.map((d) => ({ timestamp: `${d}000000`, original: "x" }));
    expect(
      filterToReleaseWindow(decRows, { year: 2026, month: 12 }).map((r) => r.timestamp.slice(0, 8)),
    ).toEqual(["20270101", "20271215"]);
  });
});
