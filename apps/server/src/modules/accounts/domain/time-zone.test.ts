import { describe, expect, it } from "vitest";
import { memberTimeZone } from "./time-zone.ts";

describe("memberTimeZone", () => {
  it("is the member's own zone when they picked one, whatever the family's", () => {
    expect(memberTimeZone({ timeZone: "America/New_York" }, "Europe/Warsaw")).toBe(
      "America/New_York",
    );
    expect(memberTimeZone({ timeZone: "UTC" }, "Europe/Warsaw")).toBe("UTC");
  });

  it("is the family's zone while the member picked none", () => {
    expect(memberTimeZone({ timeZone: null }, "Europe/Warsaw")).toBe("Europe/Warsaw");
    expect(memberTimeZone({ timeZone: null }, "Asia/Tokyo")).toBe("Asia/Tokyo");
  });
});
