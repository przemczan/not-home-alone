import { describe, expect, it } from "vitest";
import { daysUntil, expiryStateOf, groupByExpiry, monthsFrom } from "./expiry.ts";

describe("where a document stands", () => {
  it.each([
    [null, "none"],
    ["2027-01-23", "later"],
    ["2027-01-22", "soon"],
    ["2026-12-22", "soon"],
    ["2026-12-21", "expired"],
    ["2026-11-22", "expired"],
    ["2026-11-21", "long-expired"],
  ] as const)("on 22 December 2026, one of %s is %s", (expiresOn, state) => {
    expect(expiryStateOf(expiresOn, "2026-12-22")).toBe(state);
  });

  it("counts a month to the last day of a shorter one", () => {
    expect(monthsFrom("2027-03-31", -1)).toBe("2027-02-28");
    expect(monthsFrom("2028-02-29", 12)).toBe("2029-02-28");
  });

  it("counts days across a clock change", () => {
    expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
    expect(daysUntil("2026-12-21", "2026-12-22")).toBe(-1);
  });
});

it("groups the list, the lately expired with what expires soon, and leaves out empty groups", () => {
  const documents = ["2026-12-18", "2027-01-03", null, "2026-05-02"].map((expiresOn) => ({
    expiresOn,
  }));
  expect(groupByExpiry(documents, "2026-12-22")).toEqual([
    { group: "soon", documents: [{ expiresOn: "2026-12-18" }, { expiresOn: "2027-01-03" }] },
    { group: "none", documents: [{ expiresOn: null }] },
    { group: "long-expired", documents: [{ expiresOn: "2026-05-02" }] },
  ]);
});
