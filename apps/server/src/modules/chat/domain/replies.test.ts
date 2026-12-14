import { describe, expect, it } from "vitest";
import { REPLY_EXCERPT_MAX_LENGTH, replyQuoteOf } from "./replies.ts";

const repliedTo = { id: "message", authorId: "ann", deletedAt: null };

describe("a reply's quote", () => {
  it("carries the start of the text, tokens kept", () => {
    const text = `<@6f1c1f0e-0000-4000-8000-000000000002> ${"x".repeat(300)}`;
    expect(replyQuoteOf({ ...repliedTo, text }, [])).toEqual({
      messageId: "message",
      authorId: "ann",
      text: text.slice(0, REPLY_EXCERPT_MAX_LENGTH),
      fileCount: 0,
      firstFileName: null,
      deleted: false,
    });
  });

  it("counts an emoji as one character, never cutting it in half", () => {
    const quoted = replyQuoteOf({ ...repliedTo, text: "😀".repeat(250) }, []).text;
    expect(quoted).toBe("😀".repeat(REPLY_EXCERPT_MAX_LENGTH));
  });

  it("carries no text once the message is deleted", () => {
    expect(
      replyQuoteOf({ ...repliedTo, text: "", deletedAt: new Date(1) }, [{ name: "a.pdf" }]),
    ).toEqual({
      messageId: "message",
      authorId: "ann",
      text: null,
      fileCount: 0,
      firstFileName: null,
      deleted: true,
    });
  });

  it("carries its files: how many, and the first one's name", () => {
    expect(
      replyQuoteOf({ ...repliedTo, text: "" }, [{ name: "plan.pdf" }, { name: "photo.jpg" }]),
    ).toEqual({
      messageId: "message",
      authorId: "ann",
      text: "",
      fileCount: 2,
      firstFileName: "plan.pdf",
      deleted: false,
    });
  });
});
