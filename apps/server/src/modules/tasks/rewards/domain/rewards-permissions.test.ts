import { describe, expect, it } from "vitest";
import {
  mayAdjustPoints,
  mayBuyReward,
  mayDecidePurchase,
  mayManageRewards,
  mayReadPointsOf,
  mayReadPurchaseOf,
  type RewardsActor,
  type RewardsPermission,
} from "./rewards-permissions.ts";

function actor(
  memberId: string,
  permission: RewardsPermission,
  role: RewardsActor["role"] = "child",
): RewardsActor {
  return { memberId, role, permission };
}

describe("points", () => {
  it("changing them by hand is a Parent's, with view", () => {
    expect(mayAdjustPoints(actor("parent", "view", "parent"))).toBe(true);
    expect(mayAdjustPoints(actor("parent", "none", "parent"))).toBe(false);
    expect(mayAdjustPoints(actor("child", "edit"))).toBe(false);
  });

  it("a member reads their own, a Parent anyone's", () => {
    expect(mayReadPointsOf(actor("child", "view"), "child")).toBe(true);
    expect(mayReadPointsOf(actor("child", "edit"), "sibling")).toBe(false);
    expect(mayReadPointsOf(actor("child", "none"), "child")).toBe(false);
    expect(mayReadPointsOf(actor("parent", "view", "parent"), "child")).toBe(true);
  });
});

describe("rewards", () => {
  it("making, changing and deleting them, and deciding a purchase, are a Parent's, with view", () => {
    for (const allowed of [mayManageRewards, mayDecidePurchase]) {
      expect(allowed(actor("parent", "view", "parent"))).toBe(true);
      expect(allowed(actor("parent", "none", "parent"))).toBe(false);
      expect(allowed(actor("child", "edit"))).toBe(false);
    }
  });

  it("any member with view buys one", () => {
    expect(mayBuyReward(actor("child", "view"))).toBe(true);
    expect(mayBuyReward(actor("parent", "view", "parent"))).toBe(true);
    expect(mayBuyReward(actor("child", "none"))).toBe(false);
  });

  it("a member sees their own purchases, a Parent anyone's", () => {
    expect(mayReadPurchaseOf(actor("child", "view"), "child")).toBe(true);
    expect(mayReadPurchaseOf(actor("child", "edit"), "sibling")).toBe(false);
    expect(mayReadPurchaseOf(actor("child", "none"), "child")).toBe(false);
    expect(mayReadPurchaseOf(actor("parent", "view", "parent"), "child")).toBe(true);
  });
});
