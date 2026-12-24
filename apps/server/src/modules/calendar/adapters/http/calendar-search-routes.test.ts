import {
  calendarRoutes,
  problemTypes,
  SEARCH_PAGE_SIZE,
  type CalendarEvent,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules } from "../../../../modules.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

// The fake clock stands on 1 March 2026.

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function calendarFamily() {
  const family = await makeFamily({ modules });
  families.push(family);
  const ann = await family.makeSignedInMember({ role: "parent", displayName: "Ann" });
  return { family, ann };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PATCH" | "PUT",
  url: string,
  payload?: object,
): Promise<InjectResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

/** Makes an all-day event on the day. */
async function made(
  family: Family,
  member: SignedInTestMember,
  title: string,
  day: string,
  extra: object = {},
): Promise<CalendarEvent> {
  const response = await call(family, member, "POST", "/api/v1/calendar/events", {
    title,
    allDay: true,
    start: day,
    end: day,
    ...extra,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<CalendarEvent>();
}

async function search(family: Family, member: SignedInTestMember, query: string, cursor?: string) {
  const parameters = new URLSearchParams({ query, ...(cursor === undefined ? {} : { cursor }) });
  const response = await call(
    family,
    member,
    "GET",
    `/api/v1/calendar/search?${parameters.toString()}`,
  );
  expect(response.statusCode, response.body).toBe(200);
  return calendarRoutes.searchCalendarEvents.responses[200].parse(response.json());
}

/** Each event found as its title and start, in order. */
async function found(family: Family, member: SignedInTestMember, query: string): Promise<string[]> {
  const { occurrences } = await search(family, member, query);
  return occurrences.map(({ title, start }) => `${title} ${start}`);
}

/** A cursor as a page gives it, of a first page at the moment. */
function cursorAt(moment: number): string {
  return Buffer.from(JSON.stringify([moment, false, 0, "", ""])).toString("base64url");
}

describe("searching events", () => {
  it("finds past and future events by title, description and place, those to come first", async () => {
    const { family, ann } = await calendarFamily();
    await made(family, ann, "Dentysta", "1965-05-01");
    await made(family, ann, "Kontrola", "2026-02-10", { description: "u dentysty" });
    await made(family, ann, "Zęby", "2026-04-02", { place: "Dentysta, Łódź" });
    await made(family, ann, "Dentysta", "2026-03-01");
    await made(family, ann, "Basen", "2026-03-05");

    expect(await found(family, ann, "DENTYST")).toEqual([
      "Dentysta 2026-03-01",
      "Zęby 2026-04-02",
      "Kontrola 2026-02-10",
      "Dentysta 1965-05-01",
    ]);
    expect(await found(family, ann, "lodz zeby")).toEqual(["Zęby 2026-04-02"]);
    expect(await search(family, ann, "🎉")).toEqual({
      occurrences: [],
      total: 0,
      nextCursor: null,
    });
  });

  it("finds a repeating event once, and an occurrence renamed apart by its own title", async () => {
    const { family, ann } = await calendarFamily();
    const { id } = await made(family, ann, "Football", "2026-02-02", {
      repeat: { unit: "week", interval: 1, weekdays: [1], ends: { kind: "never" } },
    });
    const renamed = await call(family, ann, "PATCH", `/api/v1/calendar/events/${id}`, {
      scope: "this",
      occurrence: "2026-03-02",
      changes: { title: "Tournament" },
    });
    expect(renamed.statusCode, renamed.body).toBe(200);

    expect(await found(family, ann, "football")).toEqual(["Football 2026-03-09"]);
    expect(await found(family, ann, "tournament")).toEqual(["Tournament 2026-03-02"]);
  });

  it("finds a private event for its owner only, and a linked place's title for who may open it", async () => {
    const { family, ann } = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const ben = await family.makeSignedInMember({ role: "child" });
    await made(family, ann, "Surprise party", "2026-03-10", { private: true });
    const note = await call(family, ann, "POST", "/api/v1/notes/notes", {
      title: "Hideout",
      text: "",
    });
    const itemId = note.json<{ id: string }>().id;
    await call(family, ann, "PUT", `/api/v1/notes/notes/${itemId}/shared`);
    await made(family, ann, "Meeting", "2026-03-11", { placeLink: { module: "notes", itemId } });
    await call(family, admin, "PUT", `/api/v1/members/${ben.member.id}/permissions`, {
      permissions: { notes: "none" },
    });

    expect(await found(family, ann, "surprise")).toEqual(["Surprise party 2026-03-10"]);
    expect((await search(family, admin, "surprise")).total).toBe(0);
    expect(await found(family, admin, "hideout")).toEqual(["Meeting 2026-03-11"]);
    expect((await search(family, ben, "hideout")).total).toBe(0);
    expect((await search(family, ben, "meeting")).total).toBe(1);
  });

  it("pages the events in an order that time passing doesn't change", async () => {
    const { family, ann } = await calendarFamily();
    const today = await made(family, ann, "Trip", "2026-03-01");
    for (let count = 1; count < SEARCH_PAGE_SIZE; count += 1) {
      await made(family, ann, "Trip", "2026-03-20");
    }
    const past = await made(family, ann, "Trip", "2026-01-01");

    const first = await search(family, ann, "trip");
    // Today's event is over by the second page, but was on the first.
    family.clock.advance({ days: 2 });
    const second = await search(family, ann, "trip", first.nextCursor ?? "");

    expect(first.occurrences).toHaveLength(SEARCH_PAGE_SIZE);
    expect(first.occurrences[0]?.eventId).toBe(today.id);
    expect(second.occurrences.map((each) => each.eventId)).toEqual([past.id]);
    expect(second).toMatchObject({ total: SEARCH_PAGE_SIZE + 1, nextCursor: null });
  });

  it("refuses a cursor no page gave, one of a moment to come or before any page among them", async () => {
    const { family, ann } = await calendarFamily();
    await made(family, ann, "Trip", "2026-03-01", {
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });
    const tomorrow = family.clock.now().getTime() + 24 * 60 * 60 * 1000;

    for (const cursor of ["not-a-cursor", cursorAt(tomorrow), cursorAt(-8.64e15)]) {
      const refused = await call(
        family,
        ann,
        "GET",
        `/api/v1/calendar/search?query=trip&cursor=${cursor}`,
      );
      expect(refused.statusCode, cursor).toBe(400);
      expect(refused.json<{ type: string }>().type).toBe(problemTypes.validationFailed);
    }
  });
});
