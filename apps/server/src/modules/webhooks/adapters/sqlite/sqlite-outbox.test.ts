import { afterEach, beforeEach, expect, it } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { SqliteOutbox } from "./sqlite-outbox.ts";

const WEBHOOK = "webhook";

let database: Database;
let familyId: string;
let outbox: SqliteOutbox;
let clock: FakeClock;

beforeEach(() => {
  database = migratedDatabase();
  // The outbox alone: no webhook or member rows for its keys to lead to.
  database.sqlite.pragma("foreign_keys = off");
  familyId = ensureInstanceFamily(database.db);
  outbox = new SqliteOutbox(database.db);
  clock = new FakeClock();
});

afterEach(() => {
  database.sqlite.close();
});

function add(id: string, moduleKey = "tasks"): void {
  const event = { id, familyId, type: id, moduleKey, body: "{}", about: null, giveUpAt: null };
  outbox.add({ ...event, happenedAt: clock.now() }, [WEBHOOK]);
  clock.advance({ minutes: 1 });
}

function states(): readonly (readonly [string, string])[] {
  return outbox
    .latest(familyId, WEBHOOK, 50)
    .map(({ eventType, state }) => [eventType, state] as const);
}

it("gives up the oldest past the most that may wait", () => {
  for (const id of ["first", "second", "third"]) add(id);

  outbox.giveUpOldest(familyId, WEBHOOK, 2, clock.now());

  expect(states()).toEqual([
    ["third", "waiting"],
    ["second", "waiting"],
    ["first", "given-up"],
  ]);
});

it("gives up only what waits from the module asked for", () => {
  add("task");
  add("event", "calendar");

  outbox.giveUpWaiting(familyId, { moduleKey: "calendar" }, clock.now());

  expect(states()).toEqual([
    ["event", "given-up"],
    ["task", "waiting"],
  ]);
});

it("deletes what was finished before, with its event, and keeps what waits", () => {
  add("finished");
  outbox.giveUpWaiting(familyId, {}, clock.now());
  clock.advance({ days: 8 });
  add("waiting");

  outbox.deleteFinishedBefore(familyId, clock.now());

  expect(states()).toEqual([["waiting", "waiting"]]);
  const events = database.sqlite.prepare("SELECT id FROM webhook_outbox").pluck().all();
  expect(events).toEqual(["waiting"]);
});
