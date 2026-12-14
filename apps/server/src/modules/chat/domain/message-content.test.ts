import { MESSAGE_FILES_MAX as CONTRACT_MESSAGE_FILES_MAX } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { InvalidChatInput, InvalidMessageContent } from "./errors.ts";
import { editedText, MESSAGE_FILES_MAX, messageContent } from "./message-content.ts";
import { MESSAGE_TEXT_MAX_LENGTH } from "./message-text.ts";

const fileIds = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `file-${String(index)}`);

function refusal(work: () => unknown): string | undefined {
  try {
    work();
  } catch (error) {
    if (error instanceof InvalidMessageContent) return error.reason;
    throw error;
  }
  return undefined;
}

describe("the limit", () => {
  it("matches the contracts the web checks against", () => {
    expect(MESSAGE_FILES_MAX).toBe(CONTRACT_MESSAGE_FILES_MAX);
  });
});

describe("a new message's content", () => {
  it("trims the text, keeping the lines and spaces inside it", () => {
    expect(messageContent("  one\n\n  two\n ", [])).toEqual({ text: "one\n\n  two", fileIds: [] });
  });

  it("is up to 4,000 characters once trimmed", () => {
    const longest = "a".repeat(MESSAGE_TEXT_MAX_LENGTH);
    expect(messageContent(` ${longest} `, []).text).toBe(longest);
    expect(() => messageContent(`${longest}a`, [])).toThrow(InvalidChatInput);
  });

  it("may be files alone, kept in the order given", () => {
    expect(messageContent("  ", ["b", "a"])).toEqual({ text: "", fileIds: ["b", "a"] });
  });

  it("may be text with files", () => {
    expect(messageContent("Look", ["a"])).toEqual({ text: "Look", fileIds: ["a"] });
  });

  it.each(["", "   ", "\n\t"])("is refused with neither text nor files: %j", (text) => {
    expect(refusal(() => messageContent(text, []))).toBe("message-empty");
  });

  it("carries up to 10 files", () => {
    expect(messageContent("", fileIds(MESSAGE_FILES_MAX)).fileIds).toHaveLength(MESSAGE_FILES_MAX);
    expect(refusal(() => messageContent("Hi", fileIds(MESSAGE_FILES_MAX + 1)))).toBe(
      "too-many-files",
    );
  });

  it("carries each file once", () => {
    expect(refusal(() => messageContent("Hi", ["a", "b", "a"]))).toBe("duplicate-file");
  });
});

describe("an edited message's text", () => {
  it("is trimmed", () => {
    expect(editedText(" Later ", false)).toBe("Later");
  });

  it("may be cleared only on a message with files", () => {
    expect(editedText("  ", true)).toBe("");
    expect(refusal(() => editedText("  ", false))).toBe("message-empty");
  });

  it("is up to 4,000 characters once trimmed", () => {
    expect(() => editedText("a".repeat(MESSAGE_TEXT_MAX_LENGTH + 1), true)).toThrow(
      InvalidChatInput,
    );
  });
});
