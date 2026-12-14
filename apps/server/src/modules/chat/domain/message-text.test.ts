import {
  MESSAGE_TEXT_MAX_LENGTH as CONTRACT_MESSAGE_TEXT_MAX_LENGTH,
  ROOM_NAME_MAX_LENGTH as CONTRACT_ROOM_NAME_MAX_LENGTH,
} from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { InvalidChatInput } from "./errors.ts";
import {
  MESSAGE_TEXT_MAX_LENGTH,
  messageText,
  ROOM_NAME_MAX_LENGTH,
  roomName,
} from "./message-text.ts";

describe("the limits", () => {
  it("match the contracts the web checks against", () => {
    expect(MESSAGE_TEXT_MAX_LENGTH).toBe(CONTRACT_MESSAGE_TEXT_MAX_LENGTH);
    expect(ROOM_NAME_MAX_LENGTH).toBe(CONTRACT_ROOM_NAME_MAX_LENGTH);
  });
});

describe("a message's text", () => {
  it("is trimmed", () => {
    expect(messageText("  Dinner at 7\n ")).toBe("Dinner at 7");
  });

  it("keeps the lines and spaces inside it", () => {
    expect(messageText("one\n\n  two")).toBe("one\n\n  two");
  });

  it("is up to 4,000 characters once trimmed", () => {
    const longest = "a".repeat(MESSAGE_TEXT_MAX_LENGTH);
    expect(messageText(` ${longest} `)).toBe(longest);
    expect(() => messageText(`${longest}a`)).toThrow(InvalidChatInput);
  });

  it.each(["", "   ", "\n\t"])("is refused empty: %j", (text) => {
    expect(() => messageText(text)).toThrow(InvalidChatInput);
  });
});

describe("a room's name", () => {
  it("is trimmed", () => {
    expect(roomName("  Holidays ")).toBe("Holidays");
  });

  it("is up to 80 characters once trimmed", () => {
    const longest = "b".repeat(ROOM_NAME_MAX_LENGTH);
    expect(roomName(` ${longest} `)).toBe(longest);
    expect(() => roomName(`${longest}b`)).toThrow(InvalidChatInput);
  });

  it.each(["", "  "])("is refused empty: %j", (name) => {
    expect(() => roomName(name)).toThrow(InvalidChatInput);
  });
});
