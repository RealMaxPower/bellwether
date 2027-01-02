import { describe, expect, it } from "vitest";
import { kindsWithNothingVerified } from "./prnewswire-verify";

const mfg = { kind: "manufacturing" as const };
const svc = { kind: "services" as const };

describe("kindsWithNothingVerified", () => {
  it("is empty when every listed kind has a verified row", () => {
    expect(kindsWithNothingVerified([mfg, mfg, svc, svc], [mfg, svc])).toEqual([]);
  });

  it("tolerates individual rows being dropped", () => {
    // One bad release page must not fail the monthly refresh.
    expect(kindsWithNothingVerified([mfg, mfg, mfg, svc, svc], [mfg, svc])).toEqual([]);
  });

  it("names both kinds when nothing verified at all", () => {
    // The regression: a <title> format change drops every row, and the
    // importer wrote nothing and exited 0.
    expect(kindsWithNothingVerified([mfg, mfg, svc], [])).toEqual(["manufacturing", "services"]);
  });

  it("names a kind that failed on its own", () => {
    // The title wording can change for one report and not the other.
    expect(kindsWithNothingVerified([mfg, mfg, svc, svc], [mfg, mfg])).toEqual(["services"]);
  });

  it("does not report a kind the listing never offered", () => {
    expect(kindsWithNothingVerified([mfg], [mfg])).toEqual([]);
  });
});
