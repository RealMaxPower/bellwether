import { expect, test } from "@playwright/test";
import { scenarios } from "../src/lib/fed-chair/scenarios";
import { visit } from "./support";

// Smoke test: every page loads, renders its heading, and finishes without
// console errors, uncaught exceptions or failed same-origin requests. See
// playwright.config.ts for how to run it locally and against production.

const PAGES = [
  "/",
  "/about",
  "/about-the-data",
  "/background",
  "/decompose",
  "/decompose/services",
  "/fed-chair",
  "/heatmap",
  "/heatmap/services",
  "/pmi-explained",
];

for (const path of PAGES) {
  test(`${path} loads cleanly`, async ({ page, baseURL }) => {
    const { status, problems } = await visit(page, baseURL, path);
    expect(status).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toBeVisible();
    expect(problems).toEqual([]);
  });
}

for (const scenario of scenarios) {
  test(`/fed-chair/${scenario.id} loads cleanly`, async ({ page, baseURL }) => {
    const { status, problems } = await visit(page, baseURL, `/fed-chair/${scenario.id}`);
    expect(status).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1, name: scenario.hookQuestion })).toBeVisible();
    expect(problems).toEqual([]);
  });
}

test("every page has its own title and description", async ({ request, isMobile }) => {
  test.skip(isMobile, "viewport-independent; run once");
  const paths = [...PAGES, ...scenarios.map((s) => `/fed-chair/${s.id}`)];
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const path of paths) {
    const html = await (await request.get(path)).text();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    // The layout's template appends the site name once: a page that also typed
    // it would read "About — Bellwether — Bellwether".
    expect(title.match(/Bellwether/g), path).toHaveLength(1);
    titles.add(title);
    descriptions.add(html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "");
  }
  expect(titles.size).toBe(paths.length);
  expect(descriptions.size).toBe(paths.length);
});

test("the sitemap lists every page, and robots.txt points to it", async ({ request, isMobile }) => {
  test.skip(isMobile, "viewport-independent; run once");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const expected = [...PAGES, ...scenarios.map((s) => `/fed-chair/${s.id}`)];
  expect(listed.sort()).toEqual(expected.sort());

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/^Sitemap: https:\/\/\S+\/sitemap\.xml$/m);
});

test("security headers are on pages and static files", async ({ request, isMobile }) => {
  test.skip(isMobile, "viewport-independent; run once");
  const html = await (await request.get("/")).text();
  const asset = html.match(/\/_next\/static\/[^"]+\.js/)?.[0];
  expect(asset).toBeTruthy();
  for (const path of ["/", "/heatmap", "/icon.svg", asset!]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"], path).toBe("frame-ancestors 'none'");
  }
});

test("an unknown Fed Chair scenario is a 404", async ({ page }) => {
  const response = await page.goto("/fed-chair/no-such-scenario");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Off the timeline." })).toBeVisible();
});

test("/style-guide is hidden in production", async ({ page }) => {
  const response = await page.goto("/style-guide");
  expect(response?.status()).toBe(404);
});

test("primary nav is visible on desktop", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout only");
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link")).toHaveCount(6);
});

test("menu sheet opens on mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout only");
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("navigation", { name: "Primary" }).getByRole("link")).toHaveCount(6);
});

test("metadata images are served", async ({ request, isMobile }) => {
  test.skip(isMobile, "viewport-independent; run once");
  const og = await request.get("/opengraph-image");
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toBe("image/png");

  const icon = await request.get("/icon.svg");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");
});
