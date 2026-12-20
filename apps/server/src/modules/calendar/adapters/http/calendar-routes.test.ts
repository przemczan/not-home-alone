import { randomUUID } from "node:crypto";
import {
  CALENDAR_MODULE_KEY,
  calendarEventChangedEvent,
  calendarEventCreatedEvent,
  calendarEventDeletedEvent,
  calendarEventShownEvent,
  problemMediaType,
  problemTypes,
  type CalendarEvent,
  type CalendarOccurrence,
  type CalendarOccurrenceList,
  type CalendarParticipant,
  type Permission,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { calendarModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface CalendarFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family whose calendar records what it publishes, the platform's port wrapped in a spy. */
async function calendarFamily(): Promise<CalendarFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    calendarModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const others = instanceModules.filter((module) => module !== calendarModule);
  const family = await makeFamily({ modules: [...others, recording] });
  families.push(family);
  return { ...family, published };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

type Scope = "this" | "following" | "series";

const calls = {
  list: (from: string, to: string, extra = ""): Call => ({
    method: "GET",
    url: `/api/v1/calendar/occurrences?from=${from}&to=${to}${extra}`,
  }),
  participants: (): Call => ({ method: "GET", url: "/api/v1/calendar/participants" }),
  create: (payload: object): Call => ({ method: "POST", url: "/api/v1/calendar/events", payload }),
  get: (eventId: string, occurrence?: string): Call => ({
    method: "GET",
    url: `/api/v1/calendar/events/${eventId}${occurrence === undefined ? "" : `?occurrence=${occurrence}`}`,
  }),
  change: (eventId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/calendar/events/${eventId}`,
    payload,
  }),
  delete: (eventId: string, scope?: Scope, occurrence?: string): Call => {
    const query = [
      ...(scope === undefined ? [] : [`scope=${scope}`]),
      ...(occurrence === undefined ? [] : [`occurrence=${occurrence}`]),
    ].join("&");
    return {
      method: "DELETE",
      url: `/api/v1/calendar/events/${eventId}${query === "" ? "" : `?${query}`}`,
    };
  },
  share: (eventId: string): Call => ({
    method: "POST",
    url: `/api/v1/calendar/events/${eventId}/share`,
  }),
};

/** Every route on one event but the lists and making one. */
function everyEventRoute(eventId: string): Call[] {
  return [
    calls.get(eventId),
    calls.change(eventId, { changes: { title: "Changed" } }),
    calls.delete(eventId),
    calls.share(eventId),
  ];
}

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

const timed = {
  title: "Swimming",
  allDay: false,
  start: "2026-03-10T17:00",
  end: "2026-03-10T18:00",
};

/** Five daily occurrences from 2 March at 09:00 in Warsaw. */
const fiveDays = {
  title: "Breakfast",
  allDay: false,
  start: "2026-03-02T09:00",
  end: "2026-03-02T09:30",
  timeZone: "Europe/Warsaw",
  repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 5 } },
};

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object = timed,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, member, calls.create(payload)), 201);
}

async function changed(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  payload: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, member, calls.change(eventId, payload)));
}

async function occurrences(
  family: Family,
  member: SignedInTestMember,
  from = "2026-03-01",
  to = "2026-03-31",
  extra = "&timeZone=Europe/Warsaw",
): Promise<CalendarOccurrence[]> {
  const list = await answered<CalendarOccurrenceList>(
    call(family, member, calls.list(from, to, extra)),
  );
  return list.occurrences.filter((item): item is CalendarOccurrence => item.kind === "event");
}

/** Each occurrence as its title and start, in the list's order. */
async function timeline(family: Family, member: SignedInTestMember): Promise<string[]> {
  return (await occurrences(family, member)).map(
    (occurrence) => `${occurrence.title} ${occurrence.start}`,
  );
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, admin, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [CALENDAR_MODULE_KEY]: permission } },
    }),
  );
}

async function setFamilyZone(
  family: Family,
  admin: SignedInTestMember,
  timeZone: string,
): Promise<void> {
  await answered(
    call(family, admin, {
      method: "PUT",
      url: "/api/v1/settings/family",
      payload: { name: "Kowalscy", timeZone },
    }),
  );
}

function countOf(family: Family, table: string): number {
  return (
    family.database.sqlite.prepare<[], { n: number }>(`SELECT count(*) AS n FROM ${table}`).get()
      ?.n ?? 0
  );
}

describe("the calendar routes", () => {
  it("makes a timed event in the family's zone, reads, lists, changes and deletes it", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await setFamilyZone(family, admin, "Europe/Warsaw");
    const madeAt = family.clock.now().toISOString();

    const event = await made(family, admin, {
      ...timed,
      place: " Pool ",
      participants: [admin.member.id],
    });
    expect(event).toEqual({
      id: expect.any(String),
      occurrence: null,
      title: "Swimming",
      description: "",
      place: "Pool",
      placeLink: null,
      category: "event",
      private: false,
      ownerId: admin.member.id,
      participants: [
        { memberId: admin.member.id, displayName: admin.member.displayName, removed: false },
      ],
      allDay: false,
      start: "2026-03-10T17:00",
      end: "2026-03-10T18:00",
      timeZone: "Europe/Warsaw",
      startsAt: "2026-03-10T16:00:00.000Z",
      endsAt: "2026-03-10T17:00:00.000Z",
      repeat: null,
      changed: false,
      birthYear: null,
      createdAt: madeAt,
      updatedAt: madeAt,
    });
    // Stored as the local time and its zone.
    expect(
      family.database.sqlite
        .prepare(
          "SELECT start_local, end_local, time_zone, all_day FROM calendar_events WHERE id = ?",
        )
        .get(event.id),
    ).toEqual({
      start_local: "2026-03-10T17:00",
      end_local: "2026-03-10T18:00",
      time_zone: "Europe/Warsaw",
      all_day: 0,
    });
    expect(await answered(call(family, admin, calls.get(event.id)))).toEqual(event);
    expect(await occurrences(family, admin)).toEqual([
      {
        kind: "event",
        eventId: event.id,
        occurrence: null,
        title: "Swimming",
        place: "Pool",
        placeLink: null,
        category: "event",
        private: false,
        ownerId: event.ownerId,
        participantIds: [admin.member.id],
        repeats: false,
        allDay: false,
        start: "2026-03-10T17:00",
        end: "2026-03-10T18:00",
        timeZone: "Europe/Warsaw",
        startsAt: "2026-03-10T16:00:00.000Z",
        endsAt: "2026-03-10T17:00:00.000Z",
        turns: null,
      },
    ]);

    family.clock.advance({ minutes: 5 });
    const renamed = await changed(family, admin, event.id, {
      scope: "this",
      changes: { title: "Diving", timeZone: "Europe/London" },
    });
    expect(renamed).toMatchObject({
      title: "Diving",
      timeZone: "Europe/London",
      startsAt: "2026-03-10T17:00:00.000Z",
      updatedAt: family.clock.now().toISOString(),
    });

    expect((await call(family, admin, calls.delete(event.id))).statusCode).toBe(204);
    expectProblem(await call(family, admin, calls.get(event.id)), 404, problemTypes.notFound);
    expect(countOf(family, "calendar_events")).toBe(0);
  });

  it("keeps an all-day event as days, the same in every zone", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    const event = await made(family, parent, {
      title: "Holiday",
      allDay: true,
      start: "2026-03-10",
      end: "2026-03-11",
      timeZone: "Asia/Tokyo",
      category: "holiday",
    });
    expect(event).toMatchObject({
      allDay: true,
      start: "2026-03-10",
      end: "2026-03-11",
      timeZone: null,
      startsAt: null,
      endsAt: null,
      category: "holiday",
    });
    expect(
      family.database.sqlite
        .prepare("SELECT start_local, end_local, time_zone FROM calendar_events WHERE id = ?")
        .get(event.id),
    ).toEqual({ start_local: "2026-03-10", end_local: "2026-03-11", time_zone: null });
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles"]) {
      const listed = await occurrences(
        family,
        parent,
        "2026-03-11",
        "2026-03-11",
        `&timeZone=${zone}`,
      );
      expect(listed.map((one) => [one.start, one.end])).toEqual([["2026-03-10", "2026-03-11"]]);
      expect(
        await occurrences(family, parent, "2026-03-12", "2026-03-12", `&timeZone=${zone}`),
      ).toEqual([]);
    }
  });

  it("lists the members who may take part, by name, and only those with view or edit", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      displayName: "Zofia",
    });
    const child = await family.makeSignedInMember({ role: "child", displayName: "Adam" });
    const without = await family.makeSignedInMember({ role: "child", displayName: "Basia" });
    await setPermission(family, admin, without, "none");

    expect(
      await answered<{ participants: CalendarParticipant[] }>(
        call(family, child, calls.participants()),
      ),
    ).toEqual({
      participants: [
        { memberId: child.member.id, displayName: "Adam" },
        { memberId: admin.member.id, displayName: "Zofia" },
      ],
    });
    expectProblem(
      await call(family, admin, calls.create({ ...timed, participants: [without.member.id] })),
      400,
      problemTypes.participantNotAllowed,
    );
    expectProblem(
      await call(family, admin, calls.create({ ...timed, participants: [randomUUID()] })),
      400,
      problemTypes.participantNotAllowed,
    );
    expectProblem(
      await call(
        family,
        admin,
        calls.create({ ...timed, private: true, participants: [child.member.id] }),
      ),
      400,
      problemTypes.participantNotAllowed,
    );
    const event = await made(family, admin, { ...timed, participants: [child.member.id] });
    expectProblem(
      await call(
        family,
        admin,
        calls.change(event.id, { changes: { participants: [without.member.id] } }),
      ),
      400,
      problemTypes.participantNotAllowed,
    );
  });

  it("lists only the events the caller takes part in when asked", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const theirs = await made(family, parent, { ...timed, participants: [child.member.id] });
    await made(family, parent, { ...timed, title: "Not theirs" });

    const listed = await occurrences(family, child, "2026-03-01", "2026-03-31", "&takingPart=true");
    expect(listed.map((one) => one.eventId)).toEqual([theirs.id]);
    expect(await occurrences(family, child, "2026-03-01", "2026-03-31", "")).toHaveLength(2);
  });

  it("refuses a range that ends before it starts or is longer than 400 days", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(
      await call(family, parent, calls.list("2026-03-02", "2026-03-01")),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, parent, calls.list("2026-01-01", "2027-02-05")),
      400,
      problemTypes.validationFailed,
    );
    await answered(call(family, parent, calls.list("2026-01-01", "2027-02-04")));
  });

  it("refuses an end before the start, a repeat not on the start, and times that don't fit", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(
      await call(family, parent, calls.create({ ...timed, end: "2026-03-10T16:00" })),
      400,
      problemTypes.eventEndsBeforeStart,
    );
    expectProblem(
      await call(
        family,
        parent,
        calls.create({
          ...timed,
          repeat: { unit: "week", interval: 1, weekdays: [1], ends: { kind: "never" } },
        }),
      ),
      400,
      problemTypes.repeatNotOnStart,
    );
    expectProblem(
      await call(
        family,
        parent,
        calls.create({
          ...timed,
          repeat: { unit: "month", interval: 1, dayOfMonth: 11, ends: { kind: "never" } },
        }),
      ),
      400,
      problemTypes.repeatNotOnStart,
    );
    expectProblem(
      await call(family, parent, calls.create({ ...timed, allDay: true })),
      400,
      problemTypes.validationFailed,
    );
    const event = await made(family, parent);
    expectProblem(
      await call(
        family,
        parent,
        calls.change(event.id, { changes: { start: "2026-03-10T19:00" } }),
      ),
      400,
      problemTypes.eventEndsBeforeStart,
    );
    expectProblem(
      await call(family, parent, calls.change(event.id, { changes: { private: true } })),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("a repeating event", () => {
  it("changes one occurrence alone, which keeps its key", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    expect(series).toMatchObject({ occurrence: "2026-03-02T09:00", changed: false });

    const one = await changed(family, parent, series.id, {
      scope: "this",
      occurrence: "2026-03-04T09:00",
      changes: { title: "Brunch", start: "2026-03-04T11:00", end: "2026-03-04T12:00" },
    });
    expect(one).toMatchObject({
      id: series.id,
      occurrence: "2026-03-04T09:00",
      title: "Brunch",
      start: "2026-03-04T11:00",
      changed: true,
      repeat: fiveDays.repeat,
    });
    expect(await timeline(family, parent)).toEqual([
      "Breakfast 2026-03-02T09:00",
      "Breakfast 2026-03-03T09:00",
      "Brunch 2026-03-04T11:00",
      "Breakfast 2026-03-05T09:00",
      "Breakfast 2026-03-06T09:00",
    ]);
    expect(await answered(call(family, parent, calls.get(series.id, "2026-03-04T09:00")))).toEqual(
      one,
    );
    expectProblem(
      await call(
        family,
        parent,
        calls.change(series.id, {
          scope: "this",
          occurrence: "2026-03-05T09:00",
          changes: { repeat: null },
        }),
      ),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(
        family,
        parent,
        calls.change(series.id, { scope: "this", changes: { title: "x" } }),
      ),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(
        family,
        parent,
        calls.change(series.id, {
          scope: "this",
          occurrence: "2026-03-04T10:00",
          changes: { title: "x" },
        }),
      ),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.get(series.id, "2026-03-07T09:00")),
      404,
      problemTypes.notFound,
    );
  });

  it("splits an after-N series in two for this and the following occurrences", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    // A changed occurrence after the split moves to the new series.
    await changed(family, parent, series.id, {
      scope: "this",
      occurrence: "2026-03-05T09:00",
      changes: { place: "Kitchen" },
    });

    const following = await changed(family, parent, series.id, {
      scope: "following",
      occurrence: "2026-03-04T09:00",
      changes: { title: "Late breakfast" },
    });
    expect(following).toMatchObject({
      occurrence: "2026-03-04T09:00",
      title: "Late breakfast",
      start: "2026-03-04T09:00",
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });
    expect(following.id).not.toBe(series.id);
    expect(await answered(call(family, parent, calls.get(series.id)))).toMatchObject({
      repeat: { ends: { kind: "after", times: 2 } },
    });
    expect(await timeline(family, parent)).toEqual([
      "Breakfast 2026-03-02T09:00",
      "Breakfast 2026-03-03T09:00",
      "Late breakfast 2026-03-04T09:00",
      "Late breakfast 2026-03-05T09:00",
      "Late breakfast 2026-03-06T09:00",
    ]);
    expect(
      await answered(call(family, parent, calls.get(following.id, "2026-03-05T09:00"))),
    ).toMatchObject({ place: "Kitchen", changed: true });
  });

  it("drops the changed occurrences it moves when the following ones' times change", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, {
      ...fiveDays,
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });
    await changed(family, parent, series.id, {
      scope: "this",
      occurrence: "2026-03-05T09:00",
      changes: { title: "Brunch" },
    });

    const following = await changed(family, parent, series.id, {
      scope: "following",
      occurrence: "2026-03-04T09:00",
      changes: { start: "2026-03-04T08:00", end: "2026-03-04T08:30" },
    });
    expect(following).toMatchObject({
      start: "2026-03-04T08:00",
      repeat: { ends: { kind: "never" } },
    });
    expect(await answered(call(family, parent, calls.get(series.id)))).toMatchObject({
      repeat: { ends: { kind: "on", date: "2026-03-03" } },
    });
    expect((await timeline(family, parent)).slice(0, 4)).toEqual([
      "Breakfast 2026-03-02T09:00",
      "Breakfast 2026-03-03T09:00",
      "Breakfast 2026-03-04T08:00",
      "Breakfast 2026-03-05T08:00",
    ]);
  });

  it("changes the whole series for following on its first occurrence", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);

    const whole = await changed(family, parent, series.id, {
      scope: "following",
      occurrence: "2026-03-02T09:00",
      changes: { title: "Porridge" },
    });
    expect(whole).toMatchObject({ id: series.id, title: "Porridge" });
    expect(countOf(family, "calendar_events")).toBe(1);
  });

  it("changes the series, passing other fields to changed occurrences and resetting their times when the schedule moves", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    await changed(family, parent, series.id, {
      scope: "this",
      occurrence: "2026-03-04T09:00",
      changes: { start: "2026-03-04T11:00", end: "2026-03-04T11:30", place: "Café" },
    });

    await changed(family, parent, series.id, { changes: { title: "Porridge" } });
    expect(await timeline(family, parent)).toEqual([
      "Porridge 2026-03-02T09:00",
      "Porridge 2026-03-03T09:00",
      "Porridge 2026-03-04T11:00",
      "Porridge 2026-03-05T09:00",
      "Porridge 2026-03-06T09:00",
    ]);

    // A longer occurrence: the keys stay on the schedule, so the changed one takes its times again.
    const longer = await changed(family, parent, series.id, {
      scope: "series",
      changes: { end: "2026-03-02T10:00" },
    });
    expect(longer).toMatchObject({ occurrence: "2026-03-02T09:00", end: "2026-03-02T10:00" });
    expect(
      await answered<CalendarEvent>(call(family, parent, calls.get(series.id, "2026-03-04T09:00"))),
    ).toMatchObject({
      start: "2026-03-04T09:00",
      end: "2026-03-04T10:00",
      place: "Café",
      changed: true,
    });

    // A new start time at an occurrence: the series moves with it, and as no key is on the
    // schedule any more, the changed one goes.
    const later = await changed(family, parent, series.id, {
      scope: "series",
      occurrence: "2026-03-05T09:00",
      changes: { start: "2026-03-05T10:00", end: "2026-03-05T11:00" },
    });
    expect(later).toMatchObject({ occurrence: "2026-03-05T10:00", changed: false });
    expect(await timeline(family, parent)).toEqual([
      "Porridge 2026-03-02T10:00",
      "Porridge 2026-03-03T10:00",
      "Porridge 2026-03-04T10:00",
      "Porridge 2026-03-05T10:00",
      "Porridge 2026-03-06T10:00",
    ]);
    expect(countOf(family, "calendar_events")).toBe(1);
  });

  it("moves the series by as many days as the occurrence it was changed at", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);

    const moved = await changed(family, parent, series.id, {
      scope: "series",
      occurrence: "2026-03-04T09:00",
      changes: { start: "2026-03-05T08:00", end: "2026-03-05T09:00" },
    });
    expect(moved).toMatchObject({
      occurrence: "2026-03-05T08:00",
      start: "2026-03-05T08:00",
      end: "2026-03-05T09:00",
    });
    expect(await timeline(family, parent)).toEqual([
      "Breakfast 2026-03-03T08:00",
      "Breakfast 2026-03-04T08:00",
      "Breakfast 2026-03-05T08:00",
      "Breakfast 2026-03-06T08:00",
      "Breakfast 2026-03-07T08:00",
    ]);

    const refused = await call(
      family,
      parent,
      calls.change(series.id, {
        scope: "series",
        occurrence: "2026-03-05T08:00",
        changes: { end: "2026-03-05T07:00" },
      }),
    );
    expect(refused.statusCode).toBe(400);
  });

  it("deletes one occurrence, the following ones, or the series", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    await changed(family, parent, series.id, {
      scope: "this",
      occurrence: "2026-03-03T09:00",
      changes: { title: "Brunch" },
    });

    expect(
      (await call(family, parent, calls.delete(series.id, "this", "2026-03-03T09:00"))).statusCode,
    ).toBe(204);
    expect(await timeline(family, parent)).toEqual([
      "Breakfast 2026-03-02T09:00",
      "Breakfast 2026-03-04T09:00",
      "Breakfast 2026-03-05T09:00",
      "Breakfast 2026-03-06T09:00",
    ]);
    expectProblem(
      await call(family, parent, calls.get(series.id, "2026-03-03T09:00")),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.delete(series.id, "this", "2026-03-03T09:00")),
      404,
      problemTypes.notFound,
    );
    expectProblem(
      await call(family, parent, calls.delete(series.id, "following")),
      400,
      problemTypes.validationFailed,
    );

    expect(
      (await call(family, parent, calls.delete(series.id, "following", "2026-03-05T09:00")))
        .statusCode,
    ).toBe(204);
    expect(await timeline(family, parent)).toEqual([
      "Breakfast 2026-03-02T09:00",
      "Breakfast 2026-03-04T09:00",
    ]);
    expect(await answered(call(family, parent, calls.get(series.id)))).toMatchObject({
      repeat: { ends: { kind: "after", times: 3 } },
    });

    expect((await call(family, parent, calls.delete(series.id, "series"))).statusCode).toBe(204);
    expect(await timeline(family, parent)).toEqual([]);
    expect(countOf(family, "calendar_events")).toBe(0);
    expect(countOf(family, "calendar_event_exclusions")).toBe(0);
  });

  it("deletes a series whose last occurrence left is deleted alone", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    expect(
      (await call(family, parent, calls.delete(series.id, "following", "2026-03-04T09:00")))
        .statusCode,
    ).toBe(204);

    await call(family, parent, calls.delete(series.id, "this", "2026-03-02T09:00"));
    expect(countOf(family, "calendar_events")).toBe(1);
    expect(
      (await call(family, parent, calls.delete(series.id, "this", "2026-03-03T09:00"))).statusCode,
    ).toBe(204);
    expect(await timeline(family, parent)).toEqual([]);
    expect(countOf(family, "calendar_events")).toBe(0);
    expect(countOf(family, "calendar_event_exclusions")).toBe(0);
  });

  it("deletes a series when the following ones go after each one before was deleted alone", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const series = await made(family, parent, fiveDays);
    await call(family, parent, calls.delete(series.id, "this", "2026-03-02T09:00"));

    expect(
      (await call(family, parent, calls.delete(series.id, "following", "2026-03-03T09:00")))
        .statusCode,
    ).toBe(204);
    expect(await timeline(family, parent)).toEqual([]);
    expect(countOf(family, "calendar_events")).toBe(0);
  });
});

describe("who may do what", () => {
  it("lets a Child with view read, but not make or change an event", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const event = await made(family, parent);

    await answered(call(family, child, calls.get(event.id)));
    expectProblem(
      await call(family, child, calls.create(timed)),
      403,
      problemTypes.modulePermissionTooLow,
    );
    expectProblem(
      await call(family, child, calls.change(event.id, { changes: { title: "Mine" } })),
      403,
      problemTypes.modulePermissionTooLow,
    );
  });

  it("lets the owner, a Parent or an admin delete an event, and refuses another Child with edit", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const sibling = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, child, "edit");
    await setPermission(family, admin, sibling, "edit");

    const childs = await made(family, child);
    await changed(family, sibling, childs.id, { changes: { title: "Changed by a sibling" } });
    expectProblem(
      await call(family, sibling, calls.delete(childs.id)),
      403,
      problemTypes.forbidden,
    );
    expect((await call(family, child, calls.delete(childs.id))).statusCode).toBe(204);
    for (const member of [parent, admin]) {
      const event = await made(family, child);
      expect((await call(family, member, calls.delete(event.id))).statusCode).toBe(204);
    }
  });

  it("hides a private event from a Parent and an admin, and shares it once", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "parent" });

    const event = await made(family, owner, {
      ...timed,
      private: true,
      participants: [owner.member.id],
    });
    expect(event).toMatchObject({ private: true });
    for (const member of [parent, admin]) {
      for (const request of everyEventRoute(event.id)) {
        expectProblem(await call(family, member, request), 404, problemTypes.notFound);
      }
      expect(await occurrences(family, member)).toEqual([]);
    }

    expect(await answered(call(family, owner, calls.share(event.id)))).toMatchObject({
      id: event.id,
      private: false,
    });
    expect((await occurrences(family, parent)).map((one) => one.eventId)).toEqual([event.id]);
    expectProblem(
      await call(family, owner, calls.share(event.id)),
      400,
      problemTypes.eventAlreadyShared,
    );
    expectProblem(await call(family, parent, calls.share(event.id)), 403, problemTypes.forbidden);
  });

  it("answers not-found for another family's event", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { sqlite } = family.database;
    const otherFamily = randomUUID();
    const otherMember = randomUUID();
    const otherEvent = randomUUID();
    const at = family.clock.now().getTime();
    sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, 'stranger', 'Stranger', 'parent', 1, ?, 'red')",
      )
      .run(otherMember, otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO calendar_events (id, family_id, owner_id, title, description, place, category, private, all_day, start_local, end_local, time_zone, starts_at_utc, ends_at_utc, created_at, updated_at) VALUES (?, ?, ?, 'Theirs', '', '', 'event', 0, 0, '2026-03-10T17:00', '2026-03-10T18:00', 'UTC', ?, ?, ?, ?)",
      )
      .run(
        otherEvent,
        otherFamily,
        otherMember,
        Date.parse("2026-03-10T17:00Z"),
        Date.parse("2026-03-10T18:00Z"),
        at,
        at,
      );

    expect(await occurrences(family, parent)).toEqual([]);
    for (const request of everyEventRoute(otherEvent)) {
      expectProblem(await call(family, parent, request), 404, problemTypes.notFound);
    }
    expect(
      sqlite.prepare("SELECT title FROM calendar_events WHERE id = ?").get(otherEvent),
    ).toEqual({ title: "Theirs" });
  });
});

describe("switched off", () => {
  it("answers every route module-switched-off, and keeps the events for when it is on", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const event = await made(family, admin);
    const switchTo = async (on: boolean): Promise<void> => {
      await answered(
        call(family, admin, {
          method: "PUT",
          url: `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`,
          payload: { on },
        }),
      );
    };

    await switchTo(false);
    for (const request of [
      ...everyEventRoute(event.id),
      calls.list("2026-03-01", "2026-03-31"),
      calls.participants(),
      calls.create(timed),
    ]) {
      expectProblem(await call(family, admin, request), 404, problemTypes.moduleSwitchedOff);
    }

    await switchTo(true);
    expect(await answered(call(family, admin, calls.get(event.id)))).toEqual(event);
  });
});

describe("a removed member", () => {
  it("loses their private events, keeps their shared ones, and shows as removed where they take part", async () => {
    const family = await calendarFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent", displayName: "Ewa" });
    const own = await made(family, parent, { ...timed, private: true });
    const shared = await made(family, parent, { ...timed, participants: [parent.member.id] });
    const admins = await made(family, admin, { ...timed, participants: [parent.member.id] });

    const removal = await call(family, admin, {
      method: "DELETE",
      url: `/api/v1/members/${parent.member.id}`,
    });
    expect(removal.statusCode, removal.body).toBe(204);

    expect(
      family.database.sqlite
        .prepare("SELECT count(*) AS n FROM calendar_events WHERE id = ?")
        .get(own.id),
    ).toEqual({ n: 0 });
    for (const event of [shared, admins]) {
      expect(await answered(call(family, admin, calls.get(event.id)))).toMatchObject({
        participants: [{ memberId: parent.member.id, displayName: "Ewa", removed: true }],
      });
    }
    expect(await answered(call(family, admin, calls.get(shared.id)))).toMatchObject({
      ownerId: parent.member.id,
    });
    // Unchanged participants stay; a removed member can't be added again.
    await changed(family, admin, admins.id, { changes: { title: "Still them" } });
    expectProblem(
      await call(family, admin, calls.create({ ...timed, participants: [parent.member.id] })),
      400,
      problemTypes.participantNotAllowed,
    );
  });
});

describe("live events", () => {
  it("publish a shared event's changes to everyone with view, and a split as changed and created", async () => {
    const family = await calendarFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const toModule: PublishOptions = { audience: { kind: "module" } };

    const event = await made(family, parent, fiveDays);
    await changed(family, parent, event.id, { changes: { title: "Porridge" } });
    const following = await changed(family, parent, event.id, {
      scope: "following",
      occurrence: "2026-03-04T09:00",
      changes: { title: "Eggs" },
    });
    expect((await call(family, parent, calls.delete(event.id))).statusCode).toBe(204);
    // Reads and refused changes publish nothing.
    await occurrences(family, parent);
    expectProblem(
      await call(family, parent, calls.share(following.id)),
      400,
      problemTypes.eventAlreadyShared,
    );

    const of = (type: string, eventId: string): Published => ({
      event: { type, eventId },
      options: toModule,
    });
    expect(family.published).toEqual([
      of(calendarEventCreatedEvent.type, event.id),
      of(calendarEventChangedEvent.type, event.id),
      of(calendarEventChangedEvent.type, event.id),
      of(calendarEventCreatedEvent.type, following.id),
      of(calendarEventDeletedEvent.type, event.id),
    ]);
  });

  it("publish a private event's changes to its owner alone, and its sharing to everyone", async () => {
    const family = await calendarFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };

    const event = await made(family, owner, { ...timed, private: true });
    await changed(family, owner, event.id, { changes: { title: "Mine" } });
    await answered(call(family, owner, calls.share(event.id)));
    const hidden = await made(family, owner, { ...timed, private: true });
    expect((await call(family, owner, calls.delete(hidden.id))).statusCode).toBe(204);

    expect(family.published).toEqual([
      { event: { type: calendarEventCreatedEvent.type, eventId: event.id }, options: toOwner },
      { event: { type: calendarEventChangedEvent.type, eventId: event.id }, options: toOwner },
      {
        event: { type: calendarEventShownEvent.type, eventId: event.id },
        options: { audience: { kind: "module" } },
      },
      { event: { type: calendarEventCreatedEvent.type, eventId: hidden.id }, options: toOwner },
      { event: { type: calendarEventDeletedEvent.type, eventId: hidden.id }, options: toOwner },
    ]);
  });
});
