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
  "/decompose?report=services",
  "/fed-chair",
  "/heatmap",
  "/heatmap?report=services",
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
