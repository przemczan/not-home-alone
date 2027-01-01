import { describe, expect, it } from "vitest";
import { NotEnoughPoints, PurchaseAlreadyDecided, RewardSwitchedOff } from "./errors.ts";
import {
  buyReward,
  givePurchase,
  rewardBoughtEntry,
  rewardRefundedEntry,
  turnDownPurchase,
  type Buyer,
  type Purchase,
} from "./reward-purchase.ts";
import { changeReward, newReward, type Reward } from "./reward.ts";

const madeAt = new Date("2026-03-01T09:00:00.000Z");
const later = (minutes: number): Date => new Date(madeAt.getTime() + minutes * 60_000);

const kid: Buyer = { memberId: "kid", role: "child" };
const mum: Buyer = { memberId: "mum", role: "parent" };

function reward(cost = 20): Reward {
  return newReward(
    { name: "Ice cream", cost, emoji: "🍦" },
    { id: "reward", familyId: "family", createdBy: "mum" },
    madeAt,
  );
}

function bought(buyer: Buyer = kid, total = 50): Purchase {
  return buyReward(reward(), buyer, total, "purchase", later(1));
}

describe("buying a reward", () => {
  it("makes a Child's purchase wait, with the reward's name, cost and emoji from now", () => {
    expect(bought()).toEqual({
      id: "purchase",
      familyId: "family",
      rewardId: "reward",
      rewardName: "Ice cream",
      rewardEmoji: "🍦",
      points: 20,
      memberId: "kid",
      status: "waiting",
      boughtAt: later(1),
      decision: null,
    });
  });

  it("gives a Parent's purchase at once, the Parent deciding it", () => {
    expect(bought(mum)).toMatchObject({
      status: "given",
      memberId: "mum",
      decision: { by: "mum", at: later(1) },
    });
  });

  it("allows a cost equal to the total, and refuses one above it, a total below 0 too", () => {
    expect(buyReward(reward(20), kid, 20, "purchase", later(1)).points).toBe(20);
    expect(() => buyReward(reward(20), kid, 19, "purchase", later(1))).toThrow(NotEnoughPoints);
    expect(() => buyReward(reward(1), kid, -5, "purchase", later(1))).toThrow(NotEnoughPoints);
    expect(() => buyReward(reward(1), mum, 0, "purchase", later(1))).toThrow(NotEnoughPoints);
  });

  it("refuses a switched-off reward, whatever the total", () => {
    const off = changeReward(reward(), { active: false });
    expect(() => buyReward(off, kid, 1000, "purchase", later(1))).toThrow(RewardSwitchedOff);
    expect(() => buyReward(off, mum, 1000, "purchase", later(1))).toThrow(RewardSwitchedOff);
  });

  it("takes the cost from the buyer with a reward-bought entry naming the purchase", () => {
    const purchase = bought();
    expect(rewardBoughtEntry(purchase, "entry")).toEqual({
      id: "entry",
      familyId: "family",
      memberId: "kid",
      kind: "reward-bought",
      amount: -20,
      reason: null,
      taskId: null,
      taskTitle: null,
      purchaseId: "purchase",
      rewardName: "Ice cream",
      byMemberId: "kid",
      createdAt: later(1),
    });
  });
});

describe("deciding a purchase", () => {
  it("gives a waiting purchase, by the Parent", () => {
    expect(givePurchase(bought(), "mum", later(2))).toEqual({
      ...bought(),
      status: "given",
      decision: { by: "mum", at: later(2) },
    });
  });

  it("turns a waiting purchase down, giving back exactly what it took", () => {
    const purchase = bought();
    const turnedDown = turnDownPurchase(purchase, "dad", later(3));
    expect(turnedDown).toMatchObject({
      status: "turned-down",
      decision: { by: "dad", at: later(3) },
    });
    const refund = rewardRefundedEntry(turnedDown, "dad", "refund", later(3));
    expect(refund).toEqual({
      id: "refund",
      familyId: "family",
      memberId: "kid",
      kind: "reward-refunded",
      amount: 20,
      reason: null,
      taskId: null,
      taskTitle: null,
      purchaseId: "purchase",
      rewardName: "Ice cream",
      byMemberId: "dad",
      createdAt: later(3),
    });
    expect(refund.amount + rewardBoughtEntry(purchase, "entry").amount).toBe(0);
  });

  it("refunds the purchase's own points, even when its reward was deleted", () => {
    const orphan: Purchase = { ...bought(), rewardId: null };
    const refund = rewardRefundedEntry(
      turnDownPurchase(orphan, "mum", later(2)),
      "mum",
      "r",
      later(2),
    );
    expect(refund).toMatchObject({ amount: 20, rewardName: "Ice cream" });
  });

  it("decides only a waiting purchase", () => {
    const given = givePurchase(bought(), "mum", later(2));
    const turnedDown = turnDownPurchase(bought(), "mum", later(2));
    for (const decided of [given, turnedDown, bought(mum)]) {
      expect(() => givePurchase(decided, "dad", later(3))).toThrow(PurchaseAlreadyDecided);
      expect(() => turnDownPurchase(decided, "dad", later(3))).toThrow(PurchaseAlreadyDecided);
    }
  });
});
