import { expect, test } from "@playwright/test";
import { visit } from "./support";

// Behaviour the smoke test cannot see: each of these pages loaded cleanly
// while being wrong. One test per regression, named for what went wrong.

test("Services heatmap shows unresearched cells as n/a, not a measured +0", async ({
  page,
  baseURL,
}) => {
  const { problems } = await visit(page, baseURL, "/heatmap?report=services");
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
