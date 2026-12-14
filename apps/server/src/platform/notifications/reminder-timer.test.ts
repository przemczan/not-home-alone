import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  NOTE_REMINDER,
  NOTES,
  child,
  noteReminder,
  parent,
  reminderSetup,
  type ReminderSetup,
} from "../../test-support/reminder-test-module.ts";
import { reminders } from "../database/schema.ts";

const MINUTE_MS = 60 * 1000;

/** 09:00 UTC, the time the test module's daily notes are due, on the fake clock's first day. */
const NINE_O_CLOCK = "2026-03-01T09:00:00.000Z";

function loggedSetup(): { readonly setup: ReminderSetup; readonly logged: () => unknown[] } {
  const lines: string[] = [];
  const logger = pino({ level: "warn" }, { write: (line: string) => lines.push(line) });
  return {
    setup: reminderSetup({ logger }),
    logged: () => lines.map((line): unknown => JSON.parse(line)),
  };
}

function sentTo(setup: ReminderSetup): readonly string[] {
  return setup.channel.sent.map((notification) => notification.recipient.memberId);
}

/** Stores a row as a module of an older release might have left it, bypassing the port. */
function insertRow(
  setup: ReminderSetup,
  row: { readonly type: string; readonly moment: Date },
): void {
  setup.database.db
    .insert(reminders)
    .values({
      id: randomUUID(),
      familyId: setup.familyId,
      moduleKey: NOTES,
      itemId: "note-1",
      memberId: parent.memberId,
      params: null,
      link: null,
      createdAt: setup.clock.now(),
      ...row,
    })
    .run();
}

/** A setup on fake timers, whose timer stops when the test ends. */
function startedSetup(): ReminderSetup {
  vi.useFakeTimers();
  const setup = reminderSetup();
  onTestFinished(() => setup.notifications.reminderTimer.stop());
  return setup;
}

/** Moves the clock and the timers on together. */
async function advance(setup: ReminderSetup, ms: number): Promise<void> {
  setup.clock.advance({ ms });
  await vi.advanceTimersByTimeAsync(ms);
}

describe("firing a due reminder", () => {
  it("sends it once through delivery, with its item, params and link, and deletes its row", async () => {
    const setup = reminderSetup();
    setup.replace("note-1", [
      { ...noteReminder(setup, parent.memberId, 0), params: { title: "Bins" }, link: "/notes/1" },
    ]);

    await setup.notifications.reminderTimer.runDue();
    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toEqual([
      expect.objectContaining({
        recipient: parent,
        type: expect.objectContaining({ type: NOTE_REMINDER }),
        itemId: "note-1",
        params: { title: "Bins" },
        link: "/notes/1",
      }),
    ]);
    expect(setup.rows()).toEqual([]);
  });

  it("leaves a reminder not yet due", async () => {
    const setup = reminderSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 1)]);

    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toEqual([]);
    expect(setup.rows()).toHaveLength(1);
  });

  it.each<[string, (setup: ReminderSetup) => void]>([
    ["made private or deleted", (setup) => setup.notes.hidden.add("note-1")],
    ["of a switched-off module", (setup) => (setup.access.on = false)],
    [
      "of a member with permission none",
      (setup) => setup.access.permissions.set(parent.memberId, "none"),
    ],
  ])("skips a reminder of an item %s, and deletes its row", async (_case, change) => {
    const setup = reminderSetup();
    setup.replace("note-1", [
      noteReminder(setup, parent.memberId, 0),
      noteReminder(setup, child.memberId, 0),
    ]);
    change(setup);

    await setup.notifications.reminderTimer.runDue();

    // The child's skip depends on the case: hidden and switched off hide it from both.
    expect(sentTo(setup)).not.toContain(parent.memberId);
    expect(setup.rows()).toEqual([]);
  });

  it("doesn't catch up a skipped reminder once the item can be seen again", async () => {
    const setup = reminderSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);
    setup.access.on = false;
    await setup.notifications.reminderTimer.runDue();

    setup.access.on = true;
    setup.clock.advance({ minutes: 1 });
    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toEqual([]);
  });

  it("drops a reminder of a type no module declares, with a warning", async () => {
    const { setup, logged } = loggedSetup();
    insertRow(setup, { type: `${NOTES}.gone`, moment: setup.clock.now() });

    await setup.notifications.reminderTimer.runDue();

    expect(setup.rows()).toEqual([]);
    expect(logged()).toContainEqual(
      expect.objectContaining({
        msg: "Dropped a reminder of a notification type no module declares",
      }),
    );
  });
});

describe("a repeating item's next occurrence", () => {
  it("is stored once its reminder fires", async () => {
    const setup = reminderSetup();
    setup.clock.set(NINE_O_CLOCK);
    setup.notes.daily.set("note-1", [0]);
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);

    await setup.notifications.reminderTimer.runDue();

    expect(sentTo(setup)).toEqual([parent.memberId]);
    expect(setup.rows().map((row) => [row.memberId, row.moment.toISOString()])).toEqual([
      [parent.memberId, "2026-03-02T09:00:00.000Z"],
    ]);
  });

  it("is stored after a skipped reminder too", async () => {
    const setup = reminderSetup();
    setup.clock.set(NINE_O_CLOCK);
    setup.notes.daily.set("note-1", [0]);
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);
    setup.access.on = false;

    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toEqual([]);
    expect(setup.rows().map((row) => row.moment.toISOString())).toEqual([
      "2026-03-02T09:00:00.000Z",
    ]);
  });

  it("is asked for only when the member's last reminder of the occurrence is used up", async () => {
    const setup = reminderSetup();
    setup.clock.set("2026-03-01T08:00:00.000Z");
    setup.notes.daily.set("note-1", [60, 0]);
    setup.replace("note-1", [
      noteReminder(setup, parent.memberId, 0),
      noteReminder(setup, parent.memberId, 60),
      noteReminder(setup, child.memberId, 60),
    ]);

    await setup.notifications.reminderTimer.runDue();

    expect(setup.notes.askedAfter).toEqual([]);
    setup.clock.set(NINE_O_CLOCK);
    await setup.notifications.reminderTimer.runDue();

    expect(setup.notes.askedAfter).toEqual([new Date(NINE_O_CLOCK), new Date(NINE_O_CLOCK)]);
    expect(setup.rows().map((row) => [row.memberId, row.moment.toISOString()])).toEqual(
      expect.arrayContaining([
        [parent.memberId, "2026-03-02T08:00:00.000Z"],
        [parent.memberId, "2026-03-02T09:00:00.000Z"],
        [child.memberId, "2026-03-02T08:00:00.000Z"],
        [child.memberId, "2026-03-02T09:00:00.000Z"],
      ]),
    );
    expect(setup.rows()).toHaveLength(4);
  });

  it("ignores moments the module answers at or before the one used up, so it can't loop", async () => {
    const setup = reminderSetup();
    setup.clock.set(NINE_O_CLOCK);
    setup.notes.daily.set("note-1", [0]);
    setup.notes.nextReminders = (_itemId, memberId) => [
      { memberId, type: NOTE_REMINDER, moment: new Date(NINE_O_CLOCK) },
    ];
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);

    await setup.notifications.reminderTimer.runDue();

    expect(setup.rows()).toEqual([]);
  });

  it("stores nothing, and logs, when the module answers another member's reminder", async () => {
    const { setup, logged } = loggedSetup();
    setup.clock.set(NINE_O_CLOCK);
    setup.notes.nextReminders = () => [noteReminder(setup, child.memberId, 60)];
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);

    await setup.notifications.reminderTimer.runDue();

    expect(sentTo(setup)).toEqual([parent.memberId]);
    expect(setup.rows()).toEqual([]);
    expect(logged()).toContainEqual(
      expect.objectContaining({ msg: "The item's next reminders couldn't be stored" }),
    );
  });
});

describe("a late reminder", () => {
  it.each([14, 15])("%i minutes late is sent", async (minutesLate) => {
    const { setup, logged } = loggedSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, -minutesLate)]);

    await setup.notifications.reminderTimer.runDue();

    expect(sentTo(setup)).toEqual([parent.memberId]);
    expect(setup.rows()).toEqual([]);
    expect(logged()).toEqual([]);
  });

  it("16 minutes late is dropped, and logged", async () => {
    const { setup, logged } = loggedSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, -16)]);

    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toEqual([]);
    expect(setup.rows()).toEqual([]);
    expect(logged()).toContainEqual(
      expect.objectContaining({ dropped: 1, msg: "Dropped reminders more than 15 minutes late" }),
    );
  });

  it("leaves a daily item exactly one future reminder after a week's outage", async () => {
    const setup = reminderSetup();
    setup.clock.set(NINE_O_CLOCK);
    setup.notes.daily.set("note-1", [0]);
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);

    setup.clock.set("2026-03-08T09:30:00.000Z");
    await setup.notifications.reminderTimer.start();
    onTestFinished(() => setup.notifications.reminderTimer.stop());

    expect(setup.channel.sent).toEqual([]);
    expect(setup.rows().map((row) => row.moment.toISOString())).toEqual([
      "2026-03-09T09:00:00.000Z",
    ]);
  });
});

describe("the timer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("wakes at the next due reminder", async () => {
    const setup = startedSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0.5)]);
    await setup.notifications.reminderTimer.start();

    await advance(setup, 29_999);
    expect(setup.channel.sent).toEqual([]);
    await advance(setup, 1);

    expect(sentTo(setup)).toEqual([parent.memberId]);
  });

  it("never sleeps more than a minute, so it finds a reminder it wasn't told of", async () => {
    const setup = startedSetup();
    await setup.notifications.reminderTimer.start();
    insertRow(setup, { type: NOTE_REMINDER, moment: setup.clock.now() });

    await advance(setup, MINUTE_MS - 1);
    expect(setup.channel.sent).toEqual([]);
    await advance(setup, 1);

    expect(sentTo(setup)).toEqual([parent.memberId]);
  });

  it("wakes early for an earlier reminder written after it was set", async () => {
    const setup = startedSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0.75)]);
    await setup.notifications.reminderTimer.start();

    setup.replace("note-2", [noteReminder(setup, child.memberId, 0.25)]);
    await advance(setup, 0.25 * MINUTE_MS);

    expect(sentTo(setup)).toEqual([child.memberId]);
  });

  it("keeps its wake-up for a later reminder written after it was set", async () => {
    const setup = startedSetup();
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0.25)]);
    await setup.notifications.reminderTimer.start();

    setup.replace("note-2", [noteReminder(setup, child.memberId, 0.75)]);
    await advance(setup, 0.25 * MINUTE_MS);

    expect(sentTo(setup)).toEqual([parent.memberId]);
  });

  it("never sleeps more than a minute for a reminder weeks ahead written during a run", async () => {
    const setup = startedSetup();
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    setup.replace("note-1", [noteReminder(setup, parent.memberId, 0)]);
    const send = setup.channel.send.bind(setup.channel);
    vi.spyOn(setup.channel, "send").mockImplementation((batch) => {
      setup.replace("note-2", [noteReminder(setup, child.memberId, 30 * 24 * 60)]);
      send(batch);
    });

    await setup.notifications.reminderTimer.start();

    expect(sentTo(setup)).toEqual([parent.memberId]);
    const delays = setTimeoutSpy.mock.calls.map(([, delay]) => delay ?? 0);
    expect(delays.length).toBeGreaterThan(0);
    expect(Math.max(...delays)).toBeLessThanOrEqual(MINUTE_MS);
  });

  it("clears its timer when stopped", async () => {
    const setup = startedSetup();
    await setup.notifications.reminderTimer.start();
    expect(vi.getTimerCount()).toBe(1);

    await setup.notifications.reminderTimer.stop();
    insertRow(setup, { type: NOTE_REMINDER, moment: setup.clock.now() });
    setup.replace("note-2", [noteReminder(setup, child.memberId, 0)]);
    await advance(setup, 2 * MINUTE_MS);

    expect(vi.getTimerCount()).toBe(0);
    expect(setup.channel.sent).toEqual([]);
  });

  it("sends a full batch's followers in the same run", async () => {
    const setup = startedSetup();
    const many = Array.from({ length: 201 }, (_, index) =>
      noteReminder(setup, index % 2 === 0 ? parent.memberId : child.memberId, -index / 1000),
    );
    setup.replace("note-1", many);

    await setup.notifications.reminderTimer.runDue();

    expect(setup.channel.sent).toHaveLength(201);
    expect(setup.rows()).toEqual([]);
  });
});
