import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import type { Delivery } from "./audience-filter.ts";
import { REPLAY_MAX_EVENTS, ReplayBuffer, type Replay } from "./replay-buffer.ts";

const delivery: Delivery = { moduleKey: "fixture-notes", audience: { kind: "module" } };

function event(sequence: number) {
  return {
    type: "fixture-notes.note-added",
    occurredAt: "2026-03-01T09:00:00.000Z",
    sequence,
  };
}

function sequences(replay: Replay): readonly number[] | "refetch-all" {
  return replay.kind === "refetch-all"
    ? "refetch-all"
    : replay.events.map((each) => each.event.sequence);
}

describe("ReplayBuffer", () => {
  it("replays the events after a sequence, in order", () => {
    const buffer = new ReplayBuffer({ clock: new FakeClock() });
    for (const sequence of [1, 2, 3, 4]) buffer.append(event(sequence), delivery);

    expect(sequences(buffer.since(2))).toEqual([3, 4]);
    expect(sequences(buffer.since(4))).toEqual([]);
    expect(sequences(buffer.since(0))).toEqual([1, 2, 3, 4]);
  });

  it("answers refetch-all for a sequence ahead of the last one sent", () => {
    const buffer = new ReplayBuffer({ clock: new FakeClock() });
    buffer.append(event(1), delivery);

    expect(buffer.since(2)).toEqual({ kind: "refetch-all" });
  });

  it("keeps the last 30 minutes, then answers refetch-all for what fell out", () => {
    const clock = new FakeClock();
    const buffer = new ReplayBuffer({ clock });
    buffer.append(event(1), delivery);
    clock.advance({ minutes: 10 });
    buffer.append(event(2), delivery);
    clock.advance({ minutes: 20 });
    // Exactly 30 minutes old: still in the window.
    expect(sequences(buffer.since(0))).toEqual([1, 2]);

    clock.advance({ ms: 1 });
    buffer.append(event(3), delivery);

    expect(buffer.droppedThrough).toBe(1);
    expect(buffer.since(0)).toEqual({ kind: "refetch-all" });
    expect(sequences(buffer.since(1))).toEqual([2, 3]);
  });

  it("prunes on reading too, when nothing was appended for a while", () => {
    const clock = new FakeClock();
    const buffer = new ReplayBuffer({ clock });
    buffer.append(event(1), delivery);
    buffer.append(event(2), delivery);
    clock.advance({ minutes: 31 });

    expect(buffer.since(1)).toEqual({ kind: "refetch-all" });
    // Every event before the head is gone, but nothing was missed after it.
    expect(sequences(buffer.since(2))).toEqual([]);
    expect(buffer.size).toBe(0);
  });

  it("keeps at most 5,000 events", () => {
    const buffer = new ReplayBuffer({ clock: new FakeClock() });
    for (let sequence = 1; sequence <= REPLAY_MAX_EVENTS + 2; sequence += 1) {
      buffer.append(event(sequence), delivery);
    }

    expect(buffer.size).toBe(REPLAY_MAX_EVENTS);
    expect(buffer.droppedThrough).toBe(2);
    expect(buffer.since(1)).toEqual({ kind: "refetch-all" });
    expect(sequences(buffer.since(REPLAY_MAX_EVENTS))).toEqual([
      REPLAY_MAX_EVENTS + 1,
      REPLAY_MAX_EVENTS + 2,
    ]);
  });

  it("refuses an event whose sequence doesn't follow, as ephemeral events have none to give", () => {
    const buffer = new ReplayBuffer({ clock: new FakeClock() });
    buffer.append(event(1), delivery);

    expect(() => buffer.append(event(1), delivery)).toThrow(/does not follow/);
  });
});
