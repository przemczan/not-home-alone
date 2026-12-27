import { randomUUID } from "node:crypto";
import type { CalendarEvent, Note } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import {
  callAction,
  changeAssistantSettings,
  connectAssistant,
  requestAs,
  type ConnectedAssistant,
} from "../../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { SqliteOutsideCalendarRepository } from "../sqlite/sqlite-outside-calendar-repository.ts";

// The fake clock stands on 1 March 2026, and the family's time zone is UTC.

const EVENTS = "/api/v1/calendar/events";
const FIRST_WEEKS = { from: "2026-03-01", to: "2026-03-14" };

let family: Family;
let parent: SignedInTestMember;
let otherParent: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily();
  parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  otherParent = await family.makeSignedInMember({ role: "parent" });
  await changeAssistantSettings(family, parent);
  assistant = await connectAssistant(family, parent, { modules: ["calendar"] });
});
afterEach(async () => {
  await family.close();
});

async function makeEvent(
  member: SignedInTestMember,
  event: Readonly<Record<string, unknown>>,
): Promise<CalendarEvent> {
  const made = await requestAs(family, member, "POST", EVENTS, {
    allDay: false,
    start: "2026-03-02T17:00",
    end: "2026-03-02T18:00",
    ...event,
  });
  expect(made.statusCode, made.body).toBe(201);
  return made.json<CalendarEvent>();
}

function makeSwimming(): Promise<CalendarEvent> {
  return makeEvent(parent, {
    title: "Swimming",
    repeat: { unit: "week", interval: 1, weekdays: [1], ends: { kind: "never" } },
  });
}

async function eventNow(eventId: unknown, key?: string): Promise<CalendarEvent> {
  const at = key === undefined ? "" : `?occurrence=${key}`;
  const read = await requestAs(family, parent, "GET", `${EVENTS}/${String(eventId)}${at}`);
  expect(read.statusCode, read.body).toBe(200);
  return read.json<CalendarEvent>();
}

it("adds an event recorded as made through the assistant, once when the call is sent again", async () => {
  const asked = {
    title: "Camp",
    firstDay: "2026-03-06",
    lastDay: "2026-03-07",
    place: "Lake",
    takingPart: [otherParent.member.id],
    repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
  };
  const added = await callAction(family, assistant, "add_event", asked);
  expect(await callAction(family, assistant, "add_event", asked)).toEqual(added);

  const event = await eventNow(added["id"]);
  expect(added).toEqual({ id: event.id, link: `${family.origin}/calendar/events/${event.id}` });
  expect(event).toMatchObject({
    allDay: true,
    start: "2026-03-06",
    end: "2026-03-07",
    private: false,
    addedThrough: { name: "Claude" },
  });
  const listed = await callAction(family, assistant, "list_events", FIRST_WEEKS);
  expect(listed["items"]).toEqual([
    expect.objectContaining({
      id: `${event.id}@2026-03-06`,
      firstDay: "2026-03-06",
      lastDay: "2026-03-07",
      place: "Lake",
      takingPart: [otherParent.member.id],
      writtenBy: "connection",
    }),
  ]);

  const halfTimed = { title: "Late", start: "2026-03-06T10:00" };
  const refused = await callAction(family, assistant, "add_event", halfTimed);
  expect(refused.refused).toContain("start and end together");
});

it("lists at most 62 days", async () => {
  const days = { from: "2026-03-01", to: "2026-05-01" };
  expect(await callAction(family, assistant, "list_events", days)).toEqual({ items: [] });
  const longer = { ...days, to: "2026-05-02" };
  expect((await callAction(family, assistant, "list_events", longer)).refused).toContain("62 days");
});

it("answers and takes times in the family's time zone, whichever the event keeps", async () => {
  const event = await makeEvent(parent, { title: "Call", timeZone: "America/New_York" });
  const read = await callAction(family, assistant, "read", { kind: "event", id: event.id });
  expect(read).toMatchObject({
    start: "2026-03-02T22:00",
    end: "2026-03-02T23:00",
    keptInTimeZone: "America/New_York",
  });
  const changed = await callAction(family, assistant, "change_event", {
    id: event.id,
    start: "2026-03-02T20:00",
    end: "2026-03-02T21:00",
  });
  expect(changed["changed"]).toEqual({
    start: { was: "2026-03-02T22:00", now: "2026-03-02T20:00" },
    end: { was: "2026-03-02T23:00", now: "2026-03-02T21:00" },
  });
  expect(await eventNow(event.id)).toMatchObject({
    start: "2026-03-02T15:00",
    timeZone: "America/New_York",
    changedThrough: { name: "Claude" },
  });
});

it("records no change when every value given is the one there", async () => {
  const event = await makeEvent(parent, { title: "Call" });
  const { start, end } = await callAction(family, assistant, "read", {
    kind: "event",
    id: event.id,
  });
  const asked = { id: event.id, title: "Call", start, end };
  expect((await callAction(family, assistant, "change_event", asked))["changed"]).toEqual({});
  expect(await eventNow(event.id)).not.toHaveProperty("changedThrough");
});

it("changes one day of a repeating event alone, by the id list_events answers", async () => {
  const event = await makeSwimming();
  const listed = await callAction(family, assistant, "list_events", FIRST_WEEKS);
  const id = `${event.id}@2026-03-09T17:00`;
  expect(listed["items"]).toMatchObject([{ id: `${event.id}@2026-03-02T17:00` }, { id }]);

  const moved = await callAction(family, assistant, "change_event", {
    id,
    title: "Swimming gala",
    start: "2026-03-10T09:00",
    end: "2026-03-10T12:00",
  });
  expect(moved).toMatchObject({
    id,
    changed: { title: { was: "Swimming", now: "Swimming gala" } },
  });
  expect(await eventNow(event.id)).toMatchObject({ title: "Swimming", start: "2026-03-02T17:00" });
  const read = await callAction(family, assistant, "read", { kind: "event", id });
  expect(read).toMatchObject({ title: "Swimming gala", start: "2026-03-10T09:00" });
  const found = await callAction(family, assistant, "find", { words: "gala" });
  expect(found["items"]).toEqual([
    expect.objectContaining({ kind: "event", id, text: "2026-03-10T09:00 to 2026-03-10T12:00" }),
  ]);
});

it("never ends a repeat, empties a text or replaces what a day has of its own", async () => {
  const event = await makeSwimming();
  const day = `${event.id}@2026-03-09T17:00`;
  const everyDay = { id: day, everyDay: true };
  const renamed = await callAction(family, assistant, "change_event", {
    ...everyDay,
    title: "Swimming club",
  });
  expect(renamed["changed"]).toEqual({ title: { was: "Swimming", now: "Swimming club" } });
  await callAction(family, assistant, "change_event", { id: day, description: "Bring a cap" });
  const before = await eventNow(event.id, "2026-03-09T17:00");

  const once = { unit: "week", interval: 1, weekdays: [1], ends: { kind: "after", times: 1 } };
  for (const change of [
    { ...everyDay, repeat: once },
    { ...everyDay, repeat: null },
    { id: day, repeat: once },
    { ...everyDay, start: "2026-03-02T18:00", end: "2026-03-02T19:00" },
    { ...everyDay, description: "Pool 2" },
    { id: day, description: " " },
    { id: day, place: "" },
    { id: day, takingPart: [] },
    { id: `${event.id}@2026-03-10T17:00`, title: "No such day" },
    { id: `${event.id}@soon`, title: "No such day" },
  ]) {
    const answer = await callAction(family, assistant, "change_event", change);
    expect(answer.refused, JSON.stringify(change)).toBeDefined();
  }
  expect(await eventNow(event.id, "2026-03-09T17:00")).toEqual(before);
});

it("can't find, list, read or change another member's private event", async () => {
  const theirs = await makeEvent(otherParent, { title: "Surprise party", private: true });
  const { id } = theirs;
  expect(await callAction(family, assistant, "find", { words: "surprise" })).toEqual({ items: [] });
  expect(await callAction(family, assistant, "list_events", FIRST_WEEKS)).toEqual({ items: [] });
  const read = await callAction(family, assistant, "read", { kind: "event", id });
  expect(read.refused).toContain("no such");
  const changed = await callAction(family, assistant, "change_event", { id, title: "Seen" });
  expect(changed.refused).toContain("no such");
});

it("shows a linked place by its title only to an assistant that reaches its module", async () => {
  const made = await requestAs(family, parent, "POST", "/api/v1/notes/notes", {
    title: "Grandma's garden",
    text: "",
  });
  const note = made.json<Note>();
  await requestAs(family, parent, "PUT", `/api/v1/notes/notes/${note.id}/shared`);
  const event = await makeEvent(parent, {
    title: "Barbecue",
    description: "Bring salad",
    placeLink: { module: "notes", itemId: note.id },
  });
  const theirs = await connectAssistant(family, otherParent, { modules: ["calendar", "notes"] });
  const hidden = await requestAs(
    family,
    parent,
    "PUT",
    `/api/v1/members/${otherParent.member.id}/permissions`,
    { permissions: { notes: "none" } },
  );
  expect(hidden.statusCode, hidden.body).toBe(200);

  const asked = { kind: "event", id: event.id };
  const change = { id: event.id, place: "Park" };
  const byPlace = { words: "garden", module: "calendar" };
  // Its member may open the note, but Notes isn't ticked.
  const unticked = await callAction(family, assistant, "read", asked);
  expect(unticked).toMatchObject({ placeNotShown: true });
  expect(unticked).not.toHaveProperty("place");
  expect(await callAction(family, assistant, "find", byPlace)).toEqual({ items: [] });
  const listed = await callAction(family, assistant, "list_events", FIRST_WEEKS);
  expect(JSON.stringify(listed)).not.toContain("garden");
  expect((await callAction(family, assistant, "change_event", change)).refused).toBeDefined();

  const both = await connectAssistant(family, parent, { modules: ["calendar", "notes"] });
  expect(await callAction(family, both, "read", asked)).toMatchObject({
    place: "Grandma's garden",
  });
  expect((await callAction(family, both, "find", byPlace))["items"]).toHaveLength(1);
  const read = await callAction(family, theirs, "read", asked);
  expect(read).toMatchObject({
    text: "Bring salad",
    writtenBy: "member",
    writerName: parent.member.displayName,
  });
  expect(read).not.toHaveProperty("place");
  expect((await callAction(family, theirs, "change_event", change)).refused).toBeDefined();
  expect(await callAction(family, both, "change_event", change)).toMatchObject({
    changed: { place: { was: "Grandma's garden", now: "Park" } },
  });
});

it("lists a member's birthday", async () => {
  const saved = await requestAs(family, parent, "PATCH", "/api/v1/account/profile", {
    birthday: { day: 5, month: 3, year: 1986 },
  });
  expect(saved.statusCode, saved.body).toBe(200);
  expect(await callAction(family, assistant, "list_events", FIRST_WEEKS)).toEqual({
    items: [
      {
        kind: "birthday",
        memberId: parent.member.id,
        name: parent.member.displayName,
        day: "2026-03-05",
        turns: 40,
      },
    ],
  });
});

/** An outside calendar with one event, as its refresh leaves it. */
function addOutsideCalendar(name: string, ownerId: string, isPrivate: boolean): void {
  const calendars = new SqliteOutsideCalendarRepository(family.database.db);
  const id = randomUUID();
  calendars.add({
    id,
    familyId: family.familyId,
    ownerId,
    private: isPrivate,
    name,
    colour: "teal",
    sealedLink: Buffer.from("sealed"),
    etag: null,
    lastModified: null,
    lastAttemptAt: null,
    lastUpdatedAt: null,
    lastExpandedAt: null,
    expandedTimeZone: null,
    lastError: null,
    skippedEvents: 0,
    createdAt: family.clock.now(),
  });
  const texts = { title: `${name} trip\u200B`, place: "Zoo", description: "x".repeat(600) };
  calendars.replaceOccurrences(family.familyId, id, [
    { allDay: true, startDate: "2026-03-03", endDate: "2026-03-04", texts },
    { allDay: true, startDate: "2026-04-03", endDate: "2026-04-03", texts },
  ]);
}

it("gives outside events only with their tick, marked and trimmed", async () => {
  addOutsideCalendar("School", otherParent.member.id, false);
  addOutsideCalendar("Work", otherParent.member.id, true);
  const ticked = await connectAssistant(family, parent, {
    modules: ["calendar"],
    outsideCalendars: true,
  });
  const listed = await callAction(family, ticked, "list_events", FIRST_WEEKS);
  const id = expect.stringMatching(/^outside-\d+-2026-03-03$/) as unknown;
  const marked = { writtenBy: "outside", writerName: "School" };
  expect(listed["items"]).toEqual([
    {
      kind: "event",
      id,
      title: "School trip",
      firstDay: "2026-03-03",
      lastDay: "2026-03-04",
      place: "Zoo",
      link: `${family.origin}/calendar?view=day&date=2026-03-03`,
      ...marked,
    },
  ]);
  const found = await callAction(family, ticked, "find", { words: "trip" });
  expect(found["items"]).toEqual([
    expect.objectContaining({ kind: "event", id, title: "School trip", ...marked }),
  ]);
  const [item] = z.array(z.object({ id: z.string() })).parse(listed["items"]);
  const asked = { kind: "event", id: item?.id };
  const read = await callAction(family, ticked, "read", asked);
  expect(read).toMatchObject({ title: "School trip", text: `${"x".repeat(499)}…`, ...marked });
  const changed = await callAction(family, ticked, "change_event", { id: asked.id, title: "Mine" });
  expect(changed.refused).toContain("no such");
  // A refresh may give its id to another event.
  const reused = { kind: "event", id: asked.id?.replace("2026-03-03", "2026-03-05") };
  expect((await callAction(family, ticked, "read", reused)).refused).toContain("no such");

  expect(await callAction(family, assistant, "list_events", FIRST_WEEKS)).toEqual({ items: [] });
  expect(await callAction(family, assistant, "find", { words: "trip" })).toEqual({ items: [] });
  expect((await callAction(family, assistant, "read", asked)).refused).toContain("no such");
});
