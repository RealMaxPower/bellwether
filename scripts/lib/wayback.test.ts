import { describe, expect, it, vi } from "vitest";

import { captureUrl, cdxQuery, createWaybackClient, isCaptchaStub, parseRetryAfter } from "./wayback";

/** No request leaves the process: every client here is given a fake fetch. */

type Reply = Response | Error;

/** A client whose nth request gets the nth reply; the last reply repeats. */
function fakeClient(replies: (() => Reply)[], maxRetries = 2) {
  const requested: string[] = [];
  const waits: number[] = [];
  const client = createWaybackClient({
    maxRetries,
    now: () => Date.parse("2027-01-05T14:00:00Z"),
    sleep: async (ms) => void waits.push(ms),
    fetch: async (url) => {
      const reply = replies[Math.min(requested.length, replies.length - 1)]!();
      requested.push(String(url));
      if (reply instanceof Error) throw reply;
      return reply;
    },
  });
  return { client, requested, waits };
}

const ok = (body = "page") => () => new Response(body);
const status = (code: number, headers?: Record<string, string>) => () =>
  new Response("", { status: code, headers });
const dropped = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });

vi.spyOn(console, "warn").mockImplementation(() => {});

describe("createWaybackClient — refusals (HTTP 429)", () => {
  it("stops the whole run after three in a row, and sends nothing more", async () => {
    const { client, requested, waits } = fakeClient([status(429)]);
    expect(await client.page("a")).toEqual({ ok: false, reason: "refused, HTTP 429" });
    expect(requested).toHaveLength(3);
    expect(waits).toEqual([60_000, 120_000]);

    expect(client.stopped("page")).toMatch(/refused 3 requests in a row/);
    expect(client.stopped("cdx")).toBe(client.stopped("page"));
    expect(await client.page("b")).toEqual({ ok: false, reason: "not requested" });
    expect(await client.cdx("c")).toEqual({ ok: false, reason: "not requested" });
    expect(requested).toHaveLength(3);
  });

  it("waits as long as Retry-After asks, then carries on if it is served", async () => {
    const { client, requested, waits } = fakeClient([status(429, { "retry-after": "90" }), ok()]);
    expect(await client.page("a")).toEqual({ ok: true, body: "page" });
    expect(requested).toEqual(["a", "a"]);
    expect(waits[0]).toBe(90_000);
    expect(client.stopped("page")).toBeNull();
  });

  it("never waits less than the ordinary retry delay", async () => {
    const { client, waits } = fakeClient([status(429, { "retry-after": "0" }), ok()]);
    await client.page("a");
    expect(waits[0]).toBe(8_000);
  });

  it("stops at once if Retry-After is longer than the run can wait", async () => {
    const { client, requested, waits } = fakeClient([status(429, { "retry-after": "3600" })]);
    await client.page("a");
    expect(requested).toHaveLength(1);
    expect(waits).toEqual([]);
    expect(client.stopped("page")).toMatch(/60-minute wait/);
  });

  it("counts refusals across URLs, and a served page starts the count again", async () => {
    const { client, requested } = fakeClient(
      [status(429), status(429), ok(), status(429), status(429), ok()],
      2,
    );
    expect((await client.page("a")).ok).toBe(true);
    expect((await client.page("b")).ok).toBe(true);
    expect(requested).toHaveLength(6);
    expect(client.stopped("page")).toBeNull();
  });
});

describe("createWaybackClient — other failures", () => {
  it("retries a 503 after 8s and 16s, then reports it", async () => {
    const { client, requested, waits } = fakeClient([status(503)]);
    expect(await client.page("a")).toEqual({ ok: false, reason: "HTTP 503" });
    expect(requested).toHaveLength(3);
    expect(waits).toEqual([8_000, 16_000, 2_500]);
  });

  it("names what happened to a dropped connection", async () => {
    const { client } = fakeClient([dropped]);
    expect(await client.page("a")).toEqual({ ok: false, reason: "no response, ECONNREFUSED" });
  });

  it("does not retry an answer that will not change", async () => {
    const { client, requested } = fakeClient([status(404)]);
    expect(await client.page("a")).toEqual({ ok: false, reason: "HTTP 404" });
    expect(requested).toHaveLength(1);
  });

  it("gives up on one endpoint after five URLs in a row, but not on the other", async () => {
    // The index can be down while pages still load.
    const { client, requested } = fakeClient([status(503)], 0);
    for (let i = 0; i < 8; i += 1) await client.cdx(`q${i}`);
    expect(requested).toHaveLength(5);
    expect(client.stopped("cdx")).toMatch(/5 index queries in a row/);
    expect(client.stopped("page")).toBeNull();
  });
});

describe("parseRetryAfter", () => {
  const now = Date.parse("2027-01-05T14:00:00Z");
  it.each([
    [null, null],
    ["120", 120_000],
    ["Tue, 05 Jan 2027 14:02:00 GMT", 120_000],
    ["Tue, 05 Jan 2027 13:00:00 GMT", 0],
    ["soon", null],
  ])("%j → %j", (header, expected) => {
    expect(parseRetryAfter(header, now)).toBe(expected);
  });
});

describe("cdxQuery", () => {
  const query = (reply: () => Reply) =>
    cdxQuery(fakeClient([reply], 0).client, "https://example.test/", "20180101", "20271231");

  it("returns captures oldest first", async () => {
    const rows = [
      ["urlkey", "timestamp", "original"],
      ["k", "20260201000000", "https://b.test/"],
      ["k", "20250201000000", "https://a.test/"],
    ];
    expect(await query(ok(JSON.stringify(rows)))).toEqual([
      { timestamp: "20250201000000", original: "https://a.test/" },
      { timestamp: "20260201000000", original: "https://b.test/" },
    ]);
  });

  it("tells 'nothing archived' apart from 'could not answer'", async () => {
    expect(await query(ok("[]"))).toEqual([]);
    expect(await query(ok(""))).toEqual([]);
    expect(await query(status(503))).toBeNull();
    expect(await query(status(429))).toBeNull();
    expect(await query(ok("<html>Temporarily offline</html>"))).toBeNull();
  });
});

describe("captureUrl", () => {
  it("collapses doubled slashes but keeps both ://", () => {
    expect(
      captureUrl({ timestamp: "20140802101832", original: "http://www.ism.ws//ismreport//mfgrob.cfm" }),
    ).toBe("https://web.archive.org/web/20140802101832/http://www.ism.ws/ismreport/mfgrob.cfm");
  });
});

describe("isCaptchaStub", () => {
  const challenge =
    '<script src="https://www.google.com/recaptcha/api.js"></script><form><div class="g-recaptcha"></div></form>';
  const toolbar = `<!-- BEGIN WAYBACK TOOLBAR INSERT --><div>${"capture ".repeat(500)}</div><!-- END WAYBACK TOOLBAR INSERT -->`;

  it("recognises a challenge page, whatever the archive's playback adds to it", () => {
    expect(isCaptchaStub(`<html><body>${challenge}</body></html>`)).toBe(true);
    const playback = `<script>${"var a;".repeat(2_000)}</script>${toolbar}`;
    expect(isCaptchaStub(`<html><body>${playback}${challenge}</body></html>`)).toBe(true);
  });

  it("does not take a report that merely loads the script for one", () => {
    const report = `<p>${"The Manufacturing PMI registered 48.2 percent in November. ".repeat(100)}</p>`;
    expect(isCaptchaStub(`<html><body>${challenge}${report}</body></html>`)).toBe(false);
  });

  it("does not take a short page with no challenge on it for one", () => {
    expect(isCaptchaStub("<html><title>Not found</title></html>")).toBe(false);
  });
});
