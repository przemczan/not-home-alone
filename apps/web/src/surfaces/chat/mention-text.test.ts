import { describe, expect, it } from "vitest";
import { composerValue, storedText } from "./mention-text.ts";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";

const names: Record<string, string> = { [ANNA]: "Anna", [BEN]: "Ben" };
const nameOf = (memberId: string) => names[memberId] ?? "Unknown";

describe("the text a message stores", () => {
  it("puts each picked name as its token, trimmed", () => {
    expect(
      storedText({
        text: "  @Anna and @Ben, dinner?  ",
        mentions: [
          { start: 2, end: 7, memberId: ANNA },
          { start: 12, end: 16, memberId: BEN },
        ],
      }),
    ).toBe(`<@${ANNA}> and <@${BEN}>, dinner?`);
  });

  it("keeps a typed @name nobody picked as plain text", () => {
    expect(storedText({ text: "ask @Anna", mentions: [] })).toBe("ask @Anna");
  });

  it("is empty for whitespace only", () => {
    expect(storedText({ text: " \n ", mentions: [] })).toBe("");
  });
});

describe("a stored text in the composer", () => {
  it("names each token, with its mention covering the name", () => {
    expect(composerValue(`<@${ANNA}> and <@${BEN}>, dinner?`, nameOf)).toEqual({
      text: "@Anna and @Ben, dinner?",
      mentions: [
        { start: 0, end: 5, memberId: ANNA },
        { start: 10, end: 14, memberId: BEN },
      ],
    });
  });

  it("gives back the same stored text unchanged", () => {
    const stored = `Thanks <@${BEN}>!\nSee you`;
    expect(storedText(composerValue(stored, nameOf))).toBe(stored);
  });

  it("leaves a text without tokens as it is", () => {
    expect(composerValue("Dinner at seven", nameOf)).toEqual({
      text: "Dinner at seven",
      mentions: [],
    });
  });
});
