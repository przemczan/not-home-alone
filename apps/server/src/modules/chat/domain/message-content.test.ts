import { MESSAGE_FILES_MAX as CONTRACT_MESSAGE_FILES_MAX } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { InvalidChatInput, InvalidMessageContent } from "./errors.ts";
import { editedText, MESSAGE_FILES_MAX, messageContent } from "./message-content.ts";
import { MESSAGE_TEXT_MAX_LENGTH } from "./message-text.ts";

const link = { module: "notes", itemId: "note-1" };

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
    expect(messageContent("  one\n\n  two\n ", [], null)).toEqual({
      text: "one\n\n  two",
      fileIds: [],
      link: null,
      poll: null,
    });
  });

  it("is up to 4,000 characters once trimmed", () => {
    const longest = "a".repeat(MESSAGE_TEXT_MAX_LENGTH);
    expect(messageContent(` ${longest} `, [], null).text).toBe(longest);
    expect(() => messageContent(`${longest}a`, [], null)).toThrow(InvalidChatInput);
  });

  it("may be files alone, kept in the order given", () => {
    expect(messageContent("  ", ["b", "a"], null)).toEqual({
      text: "",
      fileIds: ["b", "a"],
      link: null,
      poll: null,
    });
  });

  it("may be text with files", () => {
    expect(messageContent("Look", ["a"], null)).toEqual({
      text: "Look",
      fileIds: ["a"],
      link: null,
      poll: null,
    });
  });

  it("may be a link alone", () => {
    expect(messageContent("  ", [], link)).toEqual({ text: "", fileIds: [], link, poll: null });
  });

  it("may be text with a link", () => {
    expect(messageContent("See this", [], link)).toEqual({
      text: "See this",
      fileIds: [],
      link,
      poll: null,
    });
  });

  it.each(["", "   ", "\n\t"])("is refused with no text, no files and no link: %j", (text) => {
    expect(refusal(() => messageContent(text, [], null))).toBe("message-empty");
  });

  it("carries up to 10 files", () => {
    expect(messageContent("", fileIds(MESSAGE_FILES_MAX), null).fileIds).toHaveLength(
      MESSAGE_FILES_MAX,
    );
    expect(refusal(() => messageContent("Hi", fileIds(MESSAGE_FILES_MAX + 1), null))).toBe(
      "too-many-files",
    );
  });

  it("carries each file once", () => {
    expect(refusal(() => messageContent("Hi", ["a", "b", "a"], null))).toBe("duplicate-file");
  });
});

describe("an edited message's text", () => {
  it("is trimmed", () => {
    expect(editedText(" Later ", false)).toBe("Later");
  });

  it("may be cleared only on a message with files or a link", () => {
    expect(editedText("  ", true)).toBe("");
    expect(refusal(() => editedText("  ", false))).toBe("message-empty");
  });

  it("is up to 4,000 characters once trimmed", () => {
    expect(() => editedText("a".repeat(MESSAGE_TEXT_MAX_LENGTH + 1), true)).toThrow(
      InvalidChatInput,
    );
  });
});
