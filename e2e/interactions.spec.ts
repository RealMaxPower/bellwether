import { expect, test } from "@playwright/test";
import { visit } from "./support";

// Behaviour the smoke test cannot see: each of these pages loaded cleanly
// while being wrong. One test per regression, named for what went wrong.

test("Services heatmap shows unresearched cells as n/a, not a measured +0", async ({
  page,
  baseURL,
}) => {
  const { problems } = await visit(page, baseURL, "/heatmap/services");
  const cells = page.locator("table button");
  await expect(cells).toHaveCount(90);
  await expect(cells.filter({ hasText: /^\+0$/ })).toHaveCount(0);
  const unscored = await cells.filter({ hasText: /^n\/a$/ }).count();
  expect(unscored).toBeGreaterThan(0);
  expect(unscored).toBeLessThan(90);
  // A cell is named for what it is, not just "+77".
  await expect(cells.first()).toHaveAttribute("aria-label", /.+, .+: (no data|score [+-]\d+)/);
  // Coverage is the Services series, which does not reach back to 1948.
  await expect(page.getByText(/^1948 → \d{4}$/)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("a selected heatmap cell shows its detail on screen", async ({ page, baseURL }) => {
  await visit(page, baseURL, "/heatmap");
  // Last row: on a phone the sidebar is far above it.
  const cell = page.locator("table tbody tr").last().locator("button").first();
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  const close = page.getByRole("button", { name: "Close cell details" });
  await expect(close).toBeInViewport();
  await close.click();
  await expect(close).toHaveCount(0);
});

test("Decompose says the recession backtest cannot be scored, and presets fit the sliders", async ({
  page,
  baseURL,
}) => {
  const { problems } = await visit(page, baseURL, "/decompose");
  await expect(page.getByText(/caught the last twelve recessions/)).toHaveCount(0);
  await expect(page.getByText(/can.t be scored with the data available/)).toBeVisible();
  await page.getByRole("button", { name: "New Orders only" }).click();
  // The slider used to stop at 60 while this preset sets 100.
  await expect(page.getByRole("slider").first()).toHaveAttribute("aria-valuenow", "100");
  expect(problems).toEqual([]);
});

test("Fed Chair reveals later data after lock-in and steps without reloading", async ({
  page,
  baseURL,
}) => {
  const { problems } = await visit(page, baseURL, "/fed-chair/volcker-1979");
  const chartHeading = page.getByRole("heading", { name: /^PMI through/ });
  await expect(chartHeading).toContainText("era-locked");
  const lockIn = page.getByRole("button", { name: "Lock in decision" });
  await expect(lockIn).toBeDisabled();

  await page.getByRole("button", { name: /Hike 50 bps/ }).click();
  await lockIn.click();
  await expect(page.getByText("Decision locked")).toBeVisible();
  await expect(page.getByText("Revealed", { exact: true })).toBeVisible();
  await expect(chartHeading).not.toContainText("era-locked");

  // The stepper is client-side navigation: a full reload would drop this.
  await page.evaluate(() => {
    (window as unknown as { __kept?: boolean }).__kept = true;
  });
  const stepper = page.getByRole("navigation", { name: "Scenarios" });
  await stepper.getByRole("link", { name: /Greenspan/ }).click();
  await expect(page).toHaveURL(/\/fed-chair\/greenspan-1998$/);
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
  // The previous scenario's pick is not carried over.
  await expect(lockIn).toBeDisabled();
  await expect(chartHeading).toContainText("era-locked");

  // The answer survives a reload, and can be cleared.
  await page.goto("/fed-chair/volcker-1979", { waitUntil: "networkidle" });
  await expect(page.getByText("Decision locked")).toBeVisible();
  await page.getByRole("button", { name: /^Clear my/ }).click();
  await expect(page.getByText("Pick a rate action")).toBeVisible();
  await expect(chartHeading).toContainText("era-locked");
  expect(problems).toEqual([]);
});

test("the header marks the current section on nested routes", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout only");
  await page.goto("/fed-chair/volcker-1979");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await expect(nav.locator("[aria-current]")).toContainText("Fed Chair");
});

test("audience tabs move with the arrow keys", async ({ page }) => {
  await page.goto("/pmi-explained", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Beginner" }).focus();
  await page.keyboard.press("ArrowRight");
  const trader = page.getByRole("tab", { name: "Trader" });
  await expect(trader).toHaveAttribute("aria-selected", "true");
  await expect(trader).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Economist" })).toHaveAttribute("aria-selected", "true");
});

test("the home timeline is in the page before any script runs", async ({ browser, baseURL }) => {
  // The chart and the index used to be rendered only in the browser: visitors
  // got a grey box, then a layout shift when the real content arrived.
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator('svg[aria-label^="INDPRO"]')).toBeVisible();
  expect(await page.locator('svg a[href^="?policy="]').count()).toBeGreaterThan(0);
  await expect(page.getByText("Numbered index")).toBeVisible();
  await context.close();
});

test("a policy card follows the URL without refetching the page", async ({ page, baseURL }) => {
  const { problems } = await visit(page, baseURL, "/");
  const refetches: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname === "/" && url.searchParams.has("_rsc")) refetches.push(url.search);
  });

  const marker = page.locator('svg a[href^="?policy="]').first();
  const id = (await marker.getAttribute("href"))!.replace("?policy=", "");
  // The link's box runs from the numbered circle down to the line; the rect
  // is its hit target.
  await marker.locator("rect").click();
  const card = page.getByRole("dialog");
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`\\?policy=${id}$`));
  // Opening a card used to re-request the whole page payload.
  expect(refetches).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  expect(new URL(page.url()).search).toBe("");

  // The same URL, loaded cold, opens the same card.
  await page.goto(`/?policy=${id}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(problems).toEqual([]);
});

for (const section of ["heatmap", "decompose"]) {
  test(`old /${section}?report=services links reach the Services page`, async ({ page, request }) => {
    const res = await request.get(`/${section}?report=services`, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toContain(`/${section}/services`);

    await page.goto(`/${section}?report=services`);
    expect(new URL(page.url()).pathname).toBe(`/${section}/services`);
    await expect(page.locator('a[aria-current="page"]', { hasText: "Services" })).toBeVisible();
  });
}

test("Decompose keeps each report's weights apart", async ({ page }) => {
  await page.goto("/decompose", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New Orders only" }).click();
  const sliders = page.getByRole("slider");
  await expect(sliders.first()).toHaveAttribute("aria-valuenow", "100");

  // Services starts from its own defaults, not Manufacturing's custom blend.
  await page.getByRole("link", { name: /^Services/ }).click();
  await expect(page).toHaveURL(/\/decompose\/services$/);
  await expect(sliders).toHaveCount(4);
  for (let i = 0; i < 4; i += 1) {
    await expect(sliders.nth(i)).toHaveAttribute("aria-valuenow", "25");
  }

  // And the Manufacturing blend is still there on the way back.
  await page.getByRole("link", { name: /^Manufacturing/ }).click();
  await expect(page).toHaveURL(/\/decompose$/);
  await expect(sliders.first()).toHaveAttribute("aria-valuenow", "100");

  // A reload starts from the server's HTML, which has the defaults in it.
  await page.reload({ waitUntil: "networkidle" });
  await expect(sliders.first()).toHaveAttribute("aria-valuenow", "100");
});

test("fonts are served by the site itself", async ({ page }) => {
  const toGoogle: string[] = [];
  const fontOrigins = new Set<string>();
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (/(^|\.)(googleapis|gstatic)\.com$/.test(url.hostname)) toGoogle.push(req.url());
    if (req.resourceType() === "font") fontOrigins.add(url.origin);
  });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(toGoogle).toEqual([]);
  expect([...fontOrigins]).toEqual([new URL(page.url()).origin]);
});
