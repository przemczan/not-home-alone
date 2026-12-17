import { LAST_MESSAGE_TEXT_MAX_LENGTH as CONTRACT_LAST_MESSAGE_TEXT_MAX_LENGTH } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { LAST_MESSAGE_TEXT_MAX_LENGTH, lastMessageOf, lastMessageTextOf } from "./last-message.ts";

const token = "<@6f1c1f0e-0000-4000-8000-000000000002>";

describe("a conversation's last message", () => {
  it("is cut to the contracts' length", () => {
    expect(LAST_MESSAGE_TEXT_MAX_LENGTH).toBe(CONTRACT_LAST_MESSAGE_TEXT_MAX_LENGTH);
  });

  it("keeps a short first line whole", () => {
    expect(lastMessageTextOf(`Hi ${token}!`)).toBe(`Hi ${token}!`);
  });

  it("carries the first line only, of \\n or \\r\\n", () => {
    expect(lastMessageTextOf("First\nsecond")).toBe("First");
    expect(lastMessageTextOf("First\r\nsecond")).toBe("First");
  });

  it("cuts a long line to 140 characters", () => {
    expect(lastMessageTextOf("x".repeat(300))).toBe("x".repeat(140));
  });

  it("counts an emoji as one character, never cutting it in half", () => {
    expect(lastMessageTextOf("😀".repeat(200))).toBe("😀".repeat(140));
  });

  it("keeps a mention the cut falls in whole", () => {
    const text = `${"x".repeat(120)}${token} after`;
    expect(lastMessageTextOf(text)).toBe(`${"x".repeat(120)}${token}`);
  });

  it("keeps a mention that ends at the cut", () => {
    const text = `${"x".repeat(140 - token.length)}${token} after`;
    expect(lastMessageTextOf(text)).toBe(`${"x".repeat(140 - token.length)}${token}`);
  });

  it("keeps a mention after emoji whole, counting by code point", () => {
    const text = `${"😀".repeat(120)}${token} after`;
    expect(lastMessageTextOf(text)).toBe(`${"😀".repeat(120)}${token}`);
  });

  it("carries empty text and the file count for a message of files alone", () => {
    const createdAt = new Date(5);
    expect(lastMessageOf({ id: "m", authorId: "ann", text: "", createdAt, link: null }, 2)).toEqual(
      {
        id: "m",
        authorId: "ann",
        text: "",
        fileCount: 2,
        link: null,
        createdAt,
      },
    );
  });

  it("carries empty text and the link for a message that is a link alone", () => {
    const createdAt = new Date(5);
    const link = { module: "notes", itemId: "note-1" };
    expect(lastMessageOf({ id: "m", authorId: "ann", text: "", createdAt, link }, 0)).toEqual({
      id: "m",
      authorId: "ann",
      text: "",
      fileCount: 0,
      link,
      createdAt,
    });
  });
});
