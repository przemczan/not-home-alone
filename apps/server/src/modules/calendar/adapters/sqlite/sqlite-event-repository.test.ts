import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough, nothingMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import type { CalendarEvent, ChangedOccurrence, EventSeries, Repeat } from "../../domain/event.ts";
import { calendarModule } from "../../index.ts";
import { SqliteCommentRepository } from "./sqlite-comment-repository.ts";
import { deleteEvents, SqliteEventRepository } from "./sqlite-event-repository.ts";
import { memberNamesOf } from "./sqlite-member-names.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

const madeAt = new Date("2026-03-01T09:00:00.000Z");

interface FamilyRows {
  readonly familyId: string;
  /** Two members: the first owns the events below unless a test says otherwise. */
  readonly memberIds: readonly [string, string];
}

/** A family with two members, inserted directly. */
function familyWithMembers({ sqlite }: Database, username: string): FamilyRows {
  const at = Date.now();
  const rows: FamilyRows = { familyId: randomUUID(), memberIds: [randomUUID(), randomUUID()] };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, at);
  for (const [index, memberId] of rows.memberIds.entries()) {
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, ?, 'parent', 0, ?, 'red')",
      )
      .run(memberId, rows.familyId, `${username}${String(index)}`, `Member ${String(index)}`, at);
  }
  return rows;
}

const daily: Repeat = { unit: "day", interval: 1, ends: { kind: "never" } };

/** An event of the family, timed on 10 March in Warsaw unless the details say otherwise. */
function event(family: FamilyRows, details: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: randomUUID(),
    familyId: family.familyId,
    ownerId: family.memberIds[0],
    private: false,
    title: "Swimming",
    description: "",
    place: "",
    placeLink: null,
    category: "sport",
    allDay: false,
    startLocal: "2026-03-10T17:00",
    endLocal: "2026-03-10T18:00",
    timeZone: "Europe/Warsaw",
    participantIds: [],
    repeat: null,
    birthYear: null,
    createdAt: madeAt,
    updatedAt: madeAt,
    ...details,
  };
}

function alone(one: CalendarEvent): EventSeries {
  return { event: one, changedOccurrences: [], exclusions: [] };
}

function changedAt(
  series: CalendarEvent,
  key: string,
  details: Partial<ChangedOccurrence> = {},
): ChangedOccurrence {
  return {
    id: randomUUID(),
    seriesId: series.id,
    originalStart: key,
    title: series.title,
    description: series.description,
    place: series.place,
    placeLink: series.placeLink,
    category: series.category,
    allDay: series.allDay,
    startLocal: key,
    endLocal: key.replace("T17:00", "T18:00"),
    timeZone: series.timeZone,
    participantIds: [],
    createdAt: madeAt,
    updatedAt: madeAt,
    ...details,
  };
}

const march = { from: new Date("2026-03-01T00:00:00Z"), to: new Date("2026-04-01T00:00:00Z") };

function idsOf(list: readonly EventSeries[]): string[] {
  return list.map((series) => series.event.id).toSorted();
}

function countOf({ sqlite }: Database, table: string, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0
  );
}

function definitionOn(opened: Database): Promise<ModuleDefinition> {
  return temporaryFileStorage(opened).then((storage) => {
    onTestFinished(() => storage.close());
    return calendarModule({
      database: opened,
      transactions: new Transactions(opened.sqlite),
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      uploads: new UploadClaims(new FakeClock()),
      media: unusedMedia,
      email: unusedEmail,
      notifications: {
        notify: async () => undefined,
        withdraw: () => undefined,
        markRead: () => undefined,
      },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      connections: { thatMayKnowWhoIsHome: () => [] },
      ...unusedWebhookPorts,
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
      audit: { record: () => undefined },
      instanceOrigin: "http://localhost:3000",
      mapsFolder: unusedMapsFolder,
      diskSpace: unusedDiskSpace,
      outgoingFetch: unusedOutgoingFetch,
      seals: unusedSeals,
      madeThrough: noMadeThrough,
      release: "0.0.0-test",
      logger: silentLogger,
      modules: { isOn: () => true },
      links: unusedLinks,
      familyPosts: unusedFamilyPosts,
      appPush: unusedAppPush,
      appSessions: unusedAppSessions,
      members: {
        find: () => undefined,
        list: () => [],
        parents: () => [],
        permissionFor: () => "none",
      },
    });
  });
}

describe("the calendar migration", () => {
  it("makes its tables, each index but the changed occurrences' unique key led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of [
      "calendar_events",
      "calendar_event_exclusions",
      "calendar_event_participants",
    ]) {
      const indexes = sqlite
        .prepare<[], { name: string; origin: string; unique: number }>(
          `PRAGMA index_list('${table}')`,
        )
        .all()
        .filter((index) => index.origin === "c" && index.unique === 0);
      for (const index of indexes) {
        const [first] = sqlite
          .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
          .all();
        expect(first?.name, index.name).toBe("family_id");
      }
    }
  });

  it("holds a changed occurrence to its series and key, and an all-day row to no zone", () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "ours");
    const series = event(family, { repeat: daily });
    new SqliteEventRepository(opened.db, nothingMadeThrough).save(alone(series));
    const insert = (
      seriesId: string | null,
      originalStart: string | null,
      timeZone: string | null,
    ) =>
      opened.sqlite
        .prepare(
          "INSERT INTO calendar_events (id, family_id, owner_id, series_id, original_start, title, description, place, category, private, all_day, start_local, end_local, time_zone, starts_at_utc, ends_at_utc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'x', '', '', 'event', 0, 0, '2026-03-10T17:00', '2026-03-10T18:00', ?, 0, 0, 0, 0)",
        )
        .run(randomUUID(), family.familyId, family.memberIds[0], seriesId, originalStart, timeZone);

    expect(() => insert(series.id, null, "UTC")).toThrow(/CHECK constraint failed/);
    expect(() => insert(null, null, null)).toThrow(/CHECK constraint failed/);
    insert(series.id, "2026-03-11T17:00", "UTC");
    expect(() => insert(series.id, "2026-03-11T17:00", "UTC")).toThrow(/UNIQUE constraint failed/);
  });
});

describe("SqliteEventRepository", () => {
  it("keeps an event with its changed occurrences, deleted keys and participants, and saves each change", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const series = event(family, {
      repeat: daily,
      participantIds: [family.memberIds[0], family.memberIds[1]].toSorted(),
    });
    const moved = changedAt(series, "2026-03-12T17:00", {
      title: "Moved",
      startLocal: "2026-03-12T19:00",
      endLocal: "2026-03-12T20:00",
      participantIds: [family.memberIds[1]],
    });
    const saved: EventSeries = {
      event: series,
      changedOccurrences: [moved],
      exclusions: ["2026-03-11T17:00"],
    };

    repository.save(saved);
    expect(repository.find(family.familyId, series.id)).toEqual(saved);
    // A changed occurrence is no event of its own.
    expect(repository.find(family.familyId, moved.id)).toBeUndefined();

    const again: EventSeries = {
      event: { ...series, title: "Diving", participantIds: [family.memberIds[0]] },
      changedOccurrences: [],
      exclusions: [],
    };
    repository.save(again);
    expect(repository.find(family.familyId, series.id)).toEqual(again);
    expect(countOf(opened, "calendar_event_participants", family.familyId)).toBe(1);
    expect(countOf(opened, "calendar_events", family.familyId)).toBe(1);
  });

  it("records what is made through a connection by the event, a series split off as made out of it", () => {
    const opened = openDatabase();
    const recorded: string[][] = [];
    const repository = new SqliteEventRepository(opened.db, {
      added: (id) => recorded.push(["added", id]),
      continued: (id, fromId) => recorded.push(["continued", id, fromId]),
      changed: (id) => recorded.push(["changed", id]),
      removed: (ids) => recorded.push(["removed", ...ids]),
      of: () => new Map(),
    });
    const family = familyWithMembers(opened, "ours");
    const series = event(family, { repeat: daily });
    const following = event(family, { repeat: daily });
    repository.save(alone(series));
    repository.save({
      event: series,
      changedOccurrences: [changedAt(series, "2026-03-12T17:00", { title: "Moved" })],
      exclusions: [],
    });
    repository.save(alone(following), series.id);
    repository.delete(family.familyId, [series.id]);

    expect(recorded).toEqual([
      ["added", series.id],
      ["changed", series.id],
      ["continued", following.id, series.id],
      ["changed", following.id],
      ["removed", series.id],
    ]);
  });

  it("keeps a place link on an event and on a changed occurrence, and clears it", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const series = event(family, {
      repeat: daily,
      placeLink: { module: "places", itemId: "pool" },
    });
    const moved = changedAt(series, "2026-03-12T17:00", {
      placeLink: { module: "places", itemId: "gym" },
    });
    const saved: EventSeries = { event: series, changedOccurrences: [moved], exclusions: [] };

    repository.save(saved);
    expect(repository.find(family.familyId, series.id)).toEqual(saved);

    const cleared: EventSeries = {
      event: { ...series, placeLink: null, place: "Town hall" },
      changedOccurrences: [{ ...moved, placeLink: null }],
      exclusions: [],
    };
    repository.save(cleared);
    expect(repository.find(family.familyId, series.id)).toEqual(cleared);
  });

  it("finds no event of another family, and keeps the stored range up to date", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const one = event(ours, {
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });
    repository.save(alone(one));

    expect(repository.find(theirs.familyId, one.id)).toBeUndefined();
    expect(
      opened.sqlite
        .prepare(
          "SELECT starts_at_utc, ends_at_utc, repeat_ends_at_utc FROM calendar_events WHERE id = ?",
        )
        .get(one.id),
    ).toEqual({
      starts_at_utc: Date.parse("2026-03-10T16:00:00Z"),
      ends_at_utc: Date.parse("2026-03-10T17:00:00Z"),
      repeat_ends_at_utc: Date.parse("2026-03-12T17:00:00Z"),
    });
    repository.save(
      alone({ ...one, repeat: null, startLocal: "2026-03-20T09:00", endLocal: "2026-03-20T10:00" }),
    );
    expect(
      opened.sqlite
        .prepare("SELECT starts_at_utc, repeat_ends_at_utc FROM calendar_events WHERE id = ?")
        .get(one.id),
    ).toEqual({ starts_at_utc: Date.parse("2026-03-20T08:00:00Z"), repeat_ends_at_utc: null });
  });

  it("narrows events down to those that may have an occurrence in the range, that the member sees", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const [me, other] = family.memberIds;
    const inMarch = event(family);
    const before = event(family, { startLocal: "2026-02-10T17:00", endLocal: "2026-02-10T18:00" });
    const after = event(family, { startLocal: "2026-04-10T17:00", endLocal: "2026-04-10T18:00" });
    const never = event(family, {
      startLocal: "2026-01-05T17:00",
      endLocal: "2026-01-05T18:00",
      repeat: daily,
    });
    const ended = event(family, {
      startLocal: "2026-01-05T17:00",
      endLocal: "2026-01-05T18:00",
      repeat: { unit: "day", interval: 1, ends: { kind: "on", date: "2026-02-01" } },
    });
    const mine = event(family, { private: true, ownerId: me });
    const theirs = event(family, { private: true, ownerId: other });
    const allDay = event(family, {
      allDay: true,
      startLocal: "2026-03-01",
      endLocal: "2026-03-01",
      timeZone: null,
    });
    // A series of April with one occurrence moved into March.
    const april = event(family, {
      startLocal: "2026-04-10T17:00",
      endLocal: "2026-04-10T18:00",
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });
    for (const one of [inMarch, before, after, never, ended, mine, theirs, allDay]) {
      repository.save(alone(one));
    }
    repository.save({
      event: april,
      changedOccurrences: [
        changedAt(april, "2026-04-11T17:00", {
          startLocal: "2026-03-30T17:00",
          endLocal: "2026-03-30T18:00",
        }),
      ],
      exclusions: [],
    });

    expect(idsOf(repository.inRange(family.familyId, me, march))).toEqual(
      [inMarch.id, never.id, mine.id, allDay.id, april.id].toSorted(),
    );
    expect(idsOf(repository.inRange(family.familyId, other, march))).toEqual(
      [inMarch.id, never.id, theirs.id, allDay.id, april.id].toSorted(),
    );
    const found = repository
      .inRange(family.familyId, me, march)
      .find((series) => series.event.id === april.id);
    expect(found?.changedOccurrences).toHaveLength(1);
  });

  it("finds the events a member sees from a moment on, a series with an occurrence moved past its end too", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const [me, other] = family.memberIds;
    const past = event(family, { startLocal: "2026-02-10T17:00", endLocal: "2026-02-10T18:00" });
    const later = event(family, { startLocal: "2030-04-10T17:00", endLocal: "2030-04-10T18:00" });
    const theirs = event(family, { private: true, ownerId: other });
    // A series of February with one occurrence moved into March.
    const february = event(family, {
      startLocal: "2026-02-10T17:00",
      endLocal: "2026-02-10T18:00",
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });
    for (const one of [past, later, theirs]) repository.save(alone(one));
    repository.save({
      event: february,
      changedOccurrences: [
        changedAt(february, "2026-02-11T17:00", {
          startLocal: "2026-03-20T17:00",
          endLocal: "2026-03-20T18:00",
        }),
      ],
      exclusions: [],
    });

    expect(idsOf(repository.seenFrom(family.familyId, me, march.from))).toEqual(
      [later.id, february.id].toSorted(),
    );
  });

  it("moves a changed occurrence to another series and drops the ones a series no longer holds", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const old = event(family, { repeat: daily });
    const kept = changedAt(old, "2026-03-11T17:00", { title: "Kept" });
    const moving = changedAt(old, "2026-03-13T17:00", {
      title: "Moving",
      participantIds: [family.memberIds[1]],
    });
    const dropped = changedAt(old, "2026-03-14T17:00", { title: "Dropped" });
    repository.save({ event: old, changedOccurrences: [kept, moving, dropped], exclusions: [] });

    const following = event(family, {
      startLocal: "2026-03-13T17:00",
      endLocal: "2026-03-13T18:00",
      repeat: daily,
    });
    const moved = { ...moving, seriesId: following.id };
    repository.save({ event: following, changedOccurrences: [moved], exclusions: [] });
    repository.save({
      event: { ...old, repeat: { ...daily, ends: { kind: "on", date: "2026-03-12" } } },
      changedOccurrences: [kept],
      exclusions: [],
    });

    expect(repository.find(family.familyId, following.id)?.changedOccurrences).toEqual([moved]);
    expect(
      repository.find(family.familyId, old.id)?.changedOccurrences.map((one) => one.title),
    ).toEqual(["Kept"]);
    expect(countOf(opened, "calendar_events", family.familyId)).toBe(4);
  });

  it("deletes events with everything of theirs, only in the family", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const one = event(ours, { repeat: daily, participantIds: [ours.memberIds[1]] });
    repository.save({
      event: one,
      changedOccurrences: [
        changedAt(one, "2026-03-11T17:00", { participantIds: [ours.memberIds[0]] }),
      ],
      exclusions: ["2026-03-12T17:00"],
    });

    deleteEvents(opened.db, theirs.familyId, [one.id]);
    expect(repository.find(ours.familyId, one.id)).toBeDefined();
    repository.delete(ours.familyId, [one.id]);

    for (const table of [
      "calendar_events",
      "calendar_event_exclusions",
      "calendar_event_participants",
    ]) {
      expect(countOf(opened, table, ours.familyId), table).toBe(0);
    }
  });

  it("keeps a comment on the row it is on, and answers the ids of the comments a delete takes", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "ours");
    const series = event(family, { repeat: daily });
    const changed = changedAt(series, "2026-03-11T17:00");
    const other = changedAt(series, "2026-03-12T17:00");
    repository.save({ event: series, changedOccurrences: [changed, other], exclusions: [] });
    const comment = (id: string, occurrence: string | null) => ({
      id,
      familyId: family.familyId,
      eventId: series.id,
      occurrence,
      authorId: family.memberIds[1],
      body: "Bring the towels",
      createdAt: madeAt,
    });
    for (const made of [
      comment("on-series", null),
      comment("on-changed", changed.originalStart),
      comment("on-other", other.originalStart),
    ]) {
      comments.addComment(made);
    }

    expect(comments.listComments(family.familyId, series.id, null)).toEqual([
      comment("on-series", null),
    ]);
    expect(comments.findComment(family.familyId, "on-changed")).toEqual(
      comment("on-changed", changed.originalStart),
    );
    expect(comments.eventOf("on-changed", family.memberIds[0])).toBe(series.id);
    // Dropping a changed occurrence takes its comments, and says which.
    expect(
      repository.save({ event: series, changedOccurrences: [changed], exclusions: [] }),
    ).toEqual(["on-other"]);
    expect(comments.listComments(family.familyId, series.id, other.originalStart)).toEqual([]);
    expect(deleteEvents(opened.db, family.familyId, [series.id]).toSorted()).toEqual([
      "on-changed",
      "on-series",
    ]);
    expect(countOf(opened, "calendar_event_comments", family.familyId)).toBe(0);
  });

  it("keeps a changed occurrence's comments when it moves to another series", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "ours");
    const old = event(family, { repeat: daily });
    const moving = changedAt(old, "2026-03-13T17:00");
    repository.save({ event: old, changedOccurrences: [moving], exclusions: [] });
    comments.addComment({
      id: "on-moving",
      familyId: family.familyId,
      eventId: old.id,
      occurrence: moving.originalStart,
      authorId: family.memberIds[0],
      body: "Later today",
      createdAt: madeAt,
    });

    const following = event(family, {
      startLocal: "2026-03-13T17:00",
      endLocal: "2026-03-13T18:00",
      repeat: daily,
    });
    repository.save({
      event: following,
      changedOccurrences: [{ ...moving, seriesId: following.id }],
      exclusions: [],
    });
    const dropped = repository.save({
      event: { ...old, repeat: { ...daily, ends: { kind: "on", date: "2026-03-12" } } },
      changedOccurrences: [],
      exclusions: [],
    });

    expect(dropped).toEqual([]);
    expect(
      comments
        .listComments(family.familyId, following.id, moving.originalStart)
        .map((one) => one.id),
    ).toEqual(["on-moving"]);
  });

  it("tells whether a member sees an event, only in their own family", () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const shared = event(ours);
    const hidden = event(ours, { private: true });
    repository.save(alone(shared));
    repository.save(alone(hidden));

    expect(repository.visibleTo(shared.id, ours.memberIds[1])).toBe(true);
    expect(repository.visibleTo(hidden.id, ours.memberIds[0])).toBe(true);
    expect(repository.visibleTo(hidden.id, ours.memberIds[1])).toBe(false);
    expect(repository.visibleTo(shared.id, theirs.memberIds[0])).toBe(false);
    expect(repository.visibleTo(randomUUID(), ours.memberIds[0])).toBe(false);
  });

  it("names the family's members, a removed one too", () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    opened.sqlite.prepare("UPDATE members SET removed_at = 1 WHERE id = ?").run(ours.memberIds[1]);

    expect(
      memberNamesOf(opened.db, ours.familyId, [...ours.memberIds, theirs.memberIds[0]]),
    ).toEqual(
      new Map([
        [
          ours.memberIds[0],
          { memberId: ours.memberIds[0], displayName: "Member 0", removed: false },
        ],
        [
          ours.memberIds[1],
          { memberId: ours.memberIds[1], displayName: "Member 1", removed: true },
        ],
      ]),
    );
  });
});

describe("the module's data handlers", () => {
  it("delete every calendar row of the family, and leave another family's", async () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      const series = event(family, { repeat: daily, participantIds: [family.memberIds[1]] });
      repository.save({
        event: series,
        changedOccurrences: [changedAt(series, "2026-03-11T17:00")],
        exclusions: ["2026-03-12T17:00"],
      });
      repository.save(alone(event(family, { private: true })));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    const counts = (familyId: string): number[] =>
      ["calendar_events", "calendar_event_exclusions", "calendar_event_participants"].map((table) =>
        countOf(opened, table, familyId),
      );
    expect(counts(ours.familyId)).toEqual([0, 0, 0]);
    expect(counts(theirs.familyId)).toEqual([3, 1, 1]);
  });

  it("delete a removed member's private events, and keep their shared ones and their taking part", async () => {
    const opened = openDatabase();
    const repository = new SqliteEventRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "ours");
    const [leaving, staying] = family.memberIds;
    const own = event(family, { ownerId: leaving, private: true, repeat: daily });
    const shared = event(family, { ownerId: leaving });
    const others = event(family, { ownerId: staying, participantIds: [leaving] });
    const othersPrivate = event(family, { ownerId: staying, private: true });
    repository.save({
      event: own,
      changedOccurrences: [changedAt(own, "2026-03-11T17:00")],
      exclusions: [],
    });
    for (const one of [shared, others, othersPrivate]) repository.save(alone(one));
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(repository.find(family.familyId, own.id)).toBeUndefined();
    expect(countOf(opened, "calendar_events", family.familyId)).toBe(3);
    expect(repository.find(family.familyId, others.id)?.event.participantIds).toEqual([leaving]);
    expect(repository.find(family.familyId, shared.id)?.event.ownerId).toBe(leaving);
  });
});
