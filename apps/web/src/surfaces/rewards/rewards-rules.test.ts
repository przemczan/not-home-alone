import { describe, expect, it } from "vitest";
import { mayManagePoints, mayManageRewards } from "./rewards-rules.ts";

describe("points and rewards", () => {
  it("sees everyone's points and changes them by hand as a Parent alone", () => {
    expect(mayManagePoints({ role: "parent" })).toBe(true);
    expect(mayManagePoints({ role: "child" })).toBe(false);
  });

  it("manages rewards as a Parent alone", () => {
    expect(mayManageRewards({ role: "parent" })).toBe(true);
    expect(mayManageRewards({ role: "child" })).toBe(false);
  });
});
