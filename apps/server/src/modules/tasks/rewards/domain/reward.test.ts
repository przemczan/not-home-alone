import { describe, expect, it } from "vitest";
import { InvalidReward } from "./errors.ts";
import { changeReward, newReward, sameReward, type Reward, type RewardDraft } from "./reward.ts";

const madeAt = new Date("2026-03-01T09:00:00.000Z");

function reward(draft: Partial<RewardDraft> = {}): Reward {
  return newReward(
    { name: "Ice cream", cost: 20, ...draft },
    { id: "reward", familyId: "family", createdBy: "parent" },
    madeAt,
  );
}

describe("a new reward", () => {
  it("is active, its texts trimmed and no description by default", () => {
    expect(reward({ name: "  Ice cream ", description: " A scoop " })).toEqual({
      id: "reward",
      familyId: "family",
      name: "Ice cream",
      description: "A scoop",
      cost: 20,
      emoji: null,
      active: true,
      createdBy: "parent",
      createdAt: madeAt,
    });
    expect(reward().description).toBe("");
  });

  it("has a name of 1–80 characters and a description of up to 500, once trimmed", () => {
    expect(reward({ name: "x".repeat(80) }).name).toHaveLength(80);
    expect(reward({ description: ` ${"x".repeat(500)} ` }).description).toHaveLength(500);
    for (const draft of [
      { name: "   " },
      { name: "x".repeat(81) },
      { description: "x".repeat(501) },
    ]) {
      expect(() => reward(draft)).toThrow(InvalidReward);
    }
  });

  it("costs a whole number of points, 1–10,000", () => {
    expect(reward({ cost: 1 }).cost).toBe(1);
    expect(reward({ cost: 10_000 }).cost).toBe(10_000);
    for (const cost of [0, -5, 10_001, 2.5, Number.NaN]) {
      expect(() => reward({ cost })).toThrow(InvalidReward);
    }
  });
});

describe("changing a reward", () => {
  it("changes only what it names, by the same rules", () => {
    const before = reward({ description: "A scoop" });

    expect(changeReward(before, { name: " Two scoops ", cost: 30 })).toEqual({
      ...before,
      name: "Two scoops",
      cost: 30,
    });
    expect(changeReward(before, { description: "" }).description).toBe("");
    expect(() => changeReward(before, { name: "" })).toThrow(InvalidReward);
    expect(() => changeReward(before, { cost: 0 })).toThrow(InvalidReward);
  });

  it("sets, keeps and takes off its emoji", () => {
    const pizza = reward({ emoji: "🍕" });
    expect(pizza.emoji).toBe("🍕");
    expect(changeReward(pizza, { cost: 30 }).emoji).toBe("🍕");
    const without = changeReward(pizza, { emoji: "" });
    expect(without.emoji).toBeNull();
    expect(sameReward(pizza, without)).toBe(false);
  });

  it("switches it off and on", () => {
    const off = changeReward(reward(), { active: false });
    expect(off.active).toBe(false);
    expect(changeReward(off, { active: true }).active).toBe(true);
  });

  it("is the same reward when nothing it holds changed", () => {
    const before = reward();
    expect(sameReward(before, changeReward(before, {}))).toBe(true);
    expect(sameReward(before, changeReward(before, { name: " Ice cream ", cost: 20 }))).toBe(true);
    expect(sameReward(before, changeReward(before, { active: false }))).toBe(false);
    expect(sameReward(before, changeReward(before, { description: "More" }))).toBe(false);
    expect(sameReward(before, changeReward(before, { cost: 21 }))).toBe(false);
  });
});
