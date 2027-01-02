import { expect, type Page } from "@playwright/test";

// Vercel Analytics loads from /_vercel/insights, which exists only on Vercel.
// Under a local `next start` it 404s, and that is not a site failure.
const isVercelInternal = (url: string) => new URL(url).pathname.startsWith("/_vercel/");

/** Load a page and return every problem seen while it loaded and hydrated. */
export async function visit(page: Page, baseURL: string | undefined, path: string) {
  const problems: string[] = [];
  const origin = new URL(baseURL!).origin;

  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const at = msg.location().url;
    if (at && isVercelInternal(at)) return;
    problems.push(`console error: ${msg.text()}${at ? ` (${at})` : ""}`);
  });
  page.on("pageerror", (err) => problems.push(`uncaught exception: ${err.message}`));
  page.on("requestfailed", (req) => {
    if (req.url().startsWith(origin) && !isVercelInternal(req.url())) {
      problems.push(`request failed: ${req.url()} (${req.failure()?.errorText})`);
    }
  });
  page.on("response", (res) => {
    if (res.url().startsWith(origin) && res.status() >= 400 && !isVercelInternal(res.url())) {
      problems.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  });

  // networkidle so client-rendered charts have hydrated and any errors they
  // throw are caught before the assertions run.
  const response = await page.goto(path, { waitUntil: "networkidle" });
  await expect(page.getByText(/Application error|Minified React error/)).toHaveCount(0);
  return { status: response?.status(), problems };
}
