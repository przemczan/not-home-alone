import {
  calendarEventSchema,
  calendarFeedRoutes,
  calendarRoutes,
  NOTES_MODULE_KEY,
  noteSchema,
  problemMediaType,
  problemTypes,
  type CalendarEvent,
  type ResolvedLink,
  type StoredLink,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { LINK_NOT_AVAILABLE_REASON } from "./problems.ts";

// An event's place as a link to another module's item (docs/modules/decisions/0017-links-as-built.md),
// linked to notes here: the calendar resolves any module's items alike, through the platform.

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

const EVENTS = "/api/v1/calendar/events";

/** A family on the instance's modules: an admin, Ann who writes notes, and Ben. */
async function placeFamily() {
  const family = await makeFamily({ modules: instanceModules });
  families.push(family);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const ann = await family.makeSignedInMember({ role: "parent", displayName: "Ann" });
  const ben = await family.makeSignedInMember({ role: "parent", displayName: "Ben" });
  return { family, admin, ann, ben };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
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

async function answered(response: Promise<InjectResponse>, status = 200): Promise<unknown> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.body === "" ? undefined : answer.json();
}

/** The reasons of the `validation-failed` problem a refused call answers. */
function refusalReasons(response: InjectResponse): string[] {
  expect(response.statusCode, response.body).toBe(400);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  const problem = response.json<{ type: string; reasons?: string[] }>();
  expect(problem.type).toBe(problemTypes.validationFailed);
  return problem.reasons ?? [];
}

async function makeNote(
  family: Family,
  member: SignedInTestMember,
  title: string,
  shared: boolean,
): Promise<string> {
  const note = noteSchema.parse(
    await answered(call(family, member, "POST", "/api/v1/notes/notes", { title, text: "" }), 201),
  );
  if (shared) {
    await answered(call(family, member, "PUT", `/api/v1/notes/notes/${note.id}/shared`));
  }
  return note.id;
}

async function notesSwitchedTo(family: Family, admin: SignedInTestMember, on: boolean) {
  const response = await call(family, admin, "PUT", `/api/v1/modules/${NOTES_MODULE_KEY}/switch`, {
    on,
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
}

async function setNotesPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
) {
  await answered(
    call(family, admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [NOTES_MODULE_KEY]: permission },
    }),
  );
}

const noteLink = (itemId: string): StoredLink => ({ module: NOTES_MODULE_KEY, itemId });

const available = (itemId: string, title: string): ResolvedLink => ({
  state: "available",
  module: NOTES_MODULE_KEY,
  itemId,
  title,
  path: `/notes/${itemId}`,
});

const notAvailable: ResolvedLink = { state: "not-available", module: NOTES_MODULE_KEY };
const switchedOff: ResolvedLink = { state: "switched-off", module: NOTES_MODULE_KEY };

function newEvent(extra: object = {}): object {
  return {
    title: "Swimming",
    allDay: false,
    start: "2026-03-10T17:00",
    end: "2026-03-10T18:00",
    timeZone: "Europe/Warsaw",
    ...extra,
  };
}

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object,
): Promise<CalendarEvent> {
  return calendarEventSchema.parse(
    await answered(call(family, member, "POST", EVENTS, payload), 201),
  );
}

async function changed(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  payload: object,
): Promise<CalendarEvent> {
  return calendarEventSchema.parse(
    await answered(call(family, member, "PATCH", `${EVENTS}/${eventId}`, payload)),
  );
}

async function eventAs(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  occurrence?: string,
): Promise<CalendarEvent> {
  const query = occurrence === undefined ? "" : `?occurrence=${occurrence}`;
  return calendarEventSchema.parse(
    await answered(call(family, member, "GET", `${EVENTS}/${eventId}${query}`)),
  );
}

/** Each listed occurrence's place link, as the member reads the list. */
async function listedPlaceLinks(
  family: Family,
  member: SignedInTestMember,
): Promise<(ResolvedLink | null)[]> {
  const list = calendarRoutes.listCalendarOccurrences.responses[200].parse(
    await answered(
      call(family, member, "GET", "/api/v1/calendar/occurrences?from=2026-03-09&to=2026-03-13"),
    ),
  );
  return list.occurrences.flatMap((item) => (item.kind === "event" ? [item.placeLink] : []));
}

/** The LOCATION of each VEVENT of the member's feed, empty for one without. */
async function feedPlaces(family: Family, member: SignedInTestMember): Promise<string[]> {
  const link = calendarFeedRoutes.makeCalendarFeedLink.responses[201].parse(
    await answered(
      call(family, member, "POST", "/api/v1/calendar/feed-link", { onlyTakingPart: false }),
      201,
    ),
  );
  const response = await family.app.inject({
    method: "GET",
    url: new URL(link.url).pathname,
    remoteAddress: family.nextAddress(),
  });
  expect(response.statusCode, response.body).toBe(200);
  const lines = response.body.replaceAll(/\r\n[ \t]/g, "").split("\r\n");
  const places: string[] = [];
  let place: string | undefined;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") place = "";
    else if (line === "END:VEVENT" && place !== undefined) {
      places.push(place);
      place = undefined;
    } else if (place !== undefined && line.startsWith("LOCATION:")) {
      place = line.slice("LOCATION:".length);
    }
  }
  return places;
}

describe("an event's place link", () => {
  it("makes, changes and clears a place link, the text place staying empty", async () => {
    const { family, ann, ben } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);
    const gym = await makeNote(family, ann, "Gym", true);

    const event = await made(family, ann, newEvent({ placeLink: noteLink(pool) }));
    expect([event.place, event.placeLink]).toEqual(["", available(pool, "Pool")]);
    expect((await eventAs(family, ben, event.id)).placeLink).toEqual(available(pool, "Pool"));

    const moved = await changed(family, ben, event.id, { changes: { placeLink: noteLink(gym) } });
    expect(moved.placeLink).toEqual(available(gym, "Gym"));

    // Text in its place: the link cleared in the same change.
    const written = await changed(family, ann, event.id, {
      changes: { place: "Town hall", placeLink: null },
    });
    expect([written.place, written.placeLink]).toEqual(["Town hall", null]);

    // And back to a link, the text emptied.
    const linked = await changed(family, ann, event.id, {
      changes: { place: "", placeLink: noteLink(pool) },
    });
    expect([linked.place, linked.placeLink]).toEqual(["", available(pool, "Pool")]);

    const cleared = await changed(family, ann, event.id, { changes: { placeLink: null } });
    expect([cleared.place, cleared.placeLink]).toEqual(["", null]);
    expect((await eventAs(family, ben, event.id)).placeLink).toBeNull();
  });

  it("refuses a place both as text and as a link, on making and once changed", async () => {
    const { family, ann } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);

    refusalReasons(
      await call(
        family,
        ann,
        "POST",
        EVENTS,
        newEvent({ place: "Town hall", placeLink: noteLink(pool) }),
      ),
    );

    const written = await made(family, ann, newEvent({ place: "Town hall" }));
    // The text it has, with a link added alone, is both once merged.
    refusalReasons(
      await call(family, ann, "PATCH", `${EVENTS}/${written.id}`, {
        changes: { placeLink: noteLink(pool) },
      }),
    );
    expect((await eventAs(family, ann, written.id)).placeLink).toBeNull();
  });

  it("refuses a link the saver can't open as link-not-available", async () => {
    const { family, ann, ben } = await placeFamily();
    const own = await makeNote(family, ann, "Ann's own", false);

    expect(
      refusalReasons(
        await call(family, ben, "POST", EVENTS, newEvent({ placeLink: noteLink(own) })),
      ),
    ).toEqual([LINK_NOT_AVAILABLE_REASON]);
    expect(
      refusalReasons(
        await call(family, ben, "POST", EVENTS, newEvent({ placeLink: noteLink("no-such-note") })),
      ),
    ).toEqual([LINK_NOT_AVAILABLE_REASON]);

    const event = await made(family, ben, newEvent());
    expect(
      refusalReasons(
        await call(family, ben, "PATCH", `${EVENTS}/${event.id}`, {
          changes: { placeLink: noteLink(own) },
        }),
      ),
    ).toEqual([LINK_NOT_AVAILABLE_REASON]);
  });

  it("keeps a link that stopped opening when other fields change", async () => {
    const { family, ann, ben } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);
    const event = await made(family, ann, newEvent({ placeLink: noteLink(pool) }));

    await answered(call(family, ann, "DELETE", `/api/v1/notes/notes/${pool}/shared`));

    const renamed = await changed(family, ben, event.id, { changes: { title: "Diving" } });
    expect([renamed.title, renamed.placeLink]).toEqual(["Diving", notAvailable]);
    // Shared again, the link the event kept opens again.
    await answered(call(family, ann, "PUT", `/api/v1/notes/notes/${pool}/shared`));
    expect((await eventAs(family, ben, event.id)).placeLink).toEqual(available(pool, "Pool"));
  });

  it("resolves for each reader on the event and in the list: available, not-available, switched-off", async () => {
    const { family, admin, ann, ben } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);
    const event = await made(family, ann, newEvent({ placeLink: noteLink(pool) }));
    await made(
      family,
      ann,
      newEvent({
        title: "Written",
        place: "Town hall",
        start: "2026-03-11T17:00",
        end: "2026-03-11T18:00",
      }),
    );

    expect(await listedPlaceLinks(family, ben)).toEqual([available(pool, "Pool"), null]);

    // Ben with none on notes: Ann still opens it, Ben doesn't.
    await setNotesPermission(family, admin, ben, "none");
    expect((await eventAs(family, ann, event.id)).placeLink).toEqual(available(pool, "Pool"));
    expect((await eventAs(family, ben, event.id)).placeLink).toEqual(notAvailable);
    expect(await listedPlaceLinks(family, ben)).toEqual([notAvailable, null]);

    await notesSwitchedTo(family, admin, false);
    expect((await eventAs(family, ann, event.id)).placeLink).toEqual(switchedOff);
    expect(await listedPlaceLinks(family, ann)).toEqual([switchedOff, null]);
  });

  it("changes one occurrence's place link alone, as any of its fields", async () => {
    const { family, ann } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);
    const gym = await makeNote(family, ann, "Gym", true);
    const series = await made(
      family,
      ann,
      newEvent({
        placeLink: noteLink(pool),
        repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
      }),
    );

    const one = await changed(family, ann, series.id, {
      scope: "this",
      occurrence: "2026-03-11T17:00",
      changes: { placeLink: noteLink(gym) },
    });
    expect(one.placeLink).toEqual(available(gym, "Gym"));
    expect((await eventAs(family, ann, series.id, "2026-03-10T17:00")).placeLink).toEqual(
      available(pool, "Pool"),
    );
    expect((await eventAs(family, ann, series.id, "2026-03-12T17:00")).placeLink).toEqual(
      available(pool, "Pool"),
    );

    // The series' text place reaches the changed occurrence too, its link cleared alike.
    await changed(family, ann, series.id, { changes: { place: "Town hall", placeLink: null } });
    const occurrence = await eventAs(family, ann, series.id, "2026-03-11T17:00");
    expect([occurrence.place, occurrence.placeLink]).toEqual(["Town hall", null]);
  });

  it("writes the link's title as the feed's LOCATION while its member opens it, else none", async () => {
    const { family, admin, ann, ben } = await placeFamily();
    const pool = await makeNote(family, ann, "Pool", true);
    await made(family, ann, newEvent({ placeLink: noteLink(pool) }));
    await made(
      family,
      ann,
      newEvent({
        title: "Written",
        place: "Town hall",
        start: "2026-03-11T17:00",
        end: "2026-03-11T18:00",
      }),
    );

    expect((await feedPlaces(family, ben)).toSorted()).toEqual(["Pool", "Town hall"]);

    await setNotesPermission(family, admin, ben, "none");
    expect((await feedPlaces(family, ben)).toSorted()).toEqual(["", "Town hall"]);
    expect((await feedPlaces(family, ann)).toSorted()).toEqual(["Pool", "Town hall"]);
  });
});
