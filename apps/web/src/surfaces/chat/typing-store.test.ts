import { typingEvent } from "@nothomealone/contracts";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearTyping,
  handleTypingEvent,
  noteTyping,
  stopTyping,
  TYPING_SHOWN_MS,
  useTypingMembers,
} from "./typing-store.ts";

const ROOM = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OTHER_ROOM = "4fad8152-6071-4f90-a132-4d5e6f708192";
const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  clearTyping();
  vi.useRealTimers();
});

function typingIn(conversationId: string, viewerId?: string) {
  return renderHook(() => useTypingMembers(conversationId, viewerId));
}

describe("who is typing", () => {
  it("lists members in the order they started, per conversation, never the viewer", () => {
    const room = typingIn(ROOM, ANNA);
    const other = typingIn(OTHER_ROOM, ANNA);

    act(() => {
      noteTyping(ROOM, BEN);
      noteTyping(ROOM, ANNA);
      noteTyping(ROOM, BEN);
    });

    expect(room.result.current).toEqual([BEN]);
    expect(typingIn(ROOM).result.current).toEqual([BEN, ANNA]);
    expect(other.result.current).toEqual([]);
  });

  it("drops a member 5 seconds after their last typing", () => {
    const room = typingIn(ROOM);
    act(() => {
      noteTyping(ROOM, BEN);
      vi.advanceTimersByTime(TYPING_SHOWN_MS - 1000);
      noteTyping(ROOM, BEN);
      vi.advanceTimersByTime(TYPING_SHOWN_MS - 1);
    });
    expect(room.result.current).toEqual([BEN]);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(room.result.current).toEqual([]);
  });

  it("drops a member at once when told, and everyone on clearing", () => {
    const room = typingIn(ROOM);
    const other = typingIn(OTHER_ROOM);
    act(() => {
      noteTyping(ROOM, BEN);
      noteTyping(ROOM, ANNA);
      noteTyping(OTHER_ROOM, BEN);
      stopTyping(ROOM, BEN);
    });
    expect(room.result.current).toEqual([ANNA]);

    act(() => {
      clearTyping();
    });
    expect(room.result.current).toEqual([]);
    expect(other.result.current).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reads the live typing event, and ignores one it can't read", () => {
    const room = typingIn(ROOM);
    act(() => {
      handleTypingEvent({ type: typingEvent.type, occurredAt: "x", conversationId: ROOM });
      handleTypingEvent({
        type: typingEvent.type,
        occurredAt: "2026-12-12T10:00:00.000Z",
        conversationId: ROOM,
        memberId: BEN,
      });
    });
    expect(room.result.current).toEqual([BEN]);
  });
});
