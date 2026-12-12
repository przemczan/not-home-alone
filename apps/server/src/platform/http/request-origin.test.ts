import { describe, expect, it } from "vitest";
import { isSameOrigin } from "./request-origin.ts";

const ORIGIN = "https://home.example.org";

describe("isSameOrigin", () => {
  it("accepts the instance's own Origin", () => {
    expect(isSameOrigin({ origin: ORIGIN }, ORIGIN)).toBe(true);
  });

  it("accepts Sec-Fetch-Site: same-origin without an Origin, as from the LAN address", () => {
    expect(isSameOrigin({ "sec-fetch-site": "same-origin" }, ORIGIN)).toBe(true);
    expect(
      isSameOrigin({ origin: "http://192.168.1.20", "sec-fetch-site": "same-origin" }, ORIGIN),
    ).toBe(true);
  });

  it("refuses another origin, a look-alike, and a request that says nothing", () => {
    expect(isSameOrigin({ origin: "https://evil.example" }, ORIGIN)).toBe(false);
    expect(isSameOrigin({ origin: "https://home.example.org.evil.example" }, ORIGIN)).toBe(false);
    expect(isSameOrigin({ origin: "http://home.example.org" }, ORIGIN)).toBe(false);
    expect(isSameOrigin({ origin: "null" }, ORIGIN)).toBe(false);
    expect(isSameOrigin({}, ORIGIN)).toBe(false);
  });

  it("refuses Sec-Fetch-Site other than same-origin", () => {
    for (const site of ["same-site", "cross-site", "none"]) {
      expect(isSameOrigin({ "sec-fetch-site": site }, ORIGIN)).toBe(false);
    }
  });
});
