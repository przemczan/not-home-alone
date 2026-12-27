import { expect, it } from "vitest";
import { outsideText } from "./cut-text.ts";
import { ANSWER_MAX_LENGTH, sizedAnswer } from "./sized-answer.ts";

it("cuts a long list and a long text to size, and says where each goes on", () => {
  const items = Array.from({ length: 120 }, (_, number) => ({ number }));
  expect(sizedAnswer({ items }, 0)).toMatchObject({ nextStartAt: 50 });
  expect(sizedAnswer({ items }, 100)).toEqual({ items: items.slice(100) });

  const text = 'A "line"\n'.repeat(5000);
  let read = "";
  for (let startAt: unknown = 0; typeof startAt === "number";) {
    const answer = sizedAnswer({ fields: { title: "Long" }, text }, startAt);
    expect(JSON.stringify(answer).length).toBeLessThanOrEqual(ANSWER_MAX_LENGTH);
    read += String(answer["text"]);
    startAt = answer["nextStartAt"];
  }
  expect(read).toBe(text);
});

it("cuts items that are long, but always gives one", () => {
  const long = { text: "x".repeat(15_000) };
  expect(sizedAnswer({ items: [long, long] }, 0)).toMatchObject({ items: [long], nextStartAt: 1 });
  const tooLong = { text: "x".repeat(30_000) };
  expect(sizedAnswer({ items: [tooLong, long] }, 0)).toMatchObject({ nextStartAt: 1 });
});

it("takes hidden characters out of a stranger's text, and cuts it", () => {
  const hidden = "\u{200B}\u{202E}\u{E0041}\u{0007}\u{FE0F}";
  expect(outsideText(`School${hidden} trip\nŁódź 🎒`)).toBe("School trip\nŁódź 🎒");
  expect(outsideText("x".repeat(600))).toHaveLength(500);
});
