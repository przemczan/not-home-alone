import { describe, expect, it } from "vitest";
import { reactionsOf } from "./reactions.ts";

const ANN = "ann";
const BEN = "ben";
const CAT = "cat";

function given(memberId: string, emoji: string, at: number) {
  return { memberId, emoji, createdAt: new Date(at) };
}

describe("a message's reactions", () => {
  it("are one per emoji, in the order each was first given, with its members in order", () => {
    expect(
      reactionsOf([
        given(CAT, "👍", 3000),
        given(ANN, "❤️", 1000),
        given(BEN, "👍", 2000),
        given(ANN, "👍", 4000),
        given(BEN, "❤️", 5000),
      ]),
    ).toEqual([
      { emoji: "❤️", memberIds: [ANN, BEN] },
      { emoji: "👍", memberIds: [BEN, CAT, ANN] },
    ]);
  });

  it("keep the order they come in when given at the same time", () => {
    expect(
      reactionsOf([given(BEN, "😂", 1000), given(ANN, "🙏", 1000), given(ANN, "😂", 1000)]),
    ).toEqual([
      { emoji: "😂", memberIds: [BEN, ANN] },
      { emoji: "🙏", memberIds: [ANN] },
    ]);
  });

  it("are none when none was given", () => {
    expect(reactionsOf([])).toEqual([]);
  });
});
