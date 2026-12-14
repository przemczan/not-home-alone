import {
  CALENDAR_MODULE_KEY,
  problemMediaType,
  problemTypes,
  type CalendarEvent,
  type CalendarOccurrenceItem,
  type CalendarOccurrenceList,
  type ProblemType,
  type UpcomingBirthday,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

// The fake clock stands on 1 March 2026.

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function newFamily(): Promise<Family> {
  const opened = await makeFamily();
  families.push(opened);
  return opened;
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

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function birthdays(
  family: Family,
  member: SignedInTestMember,
  from = "2026-03-01",
  to = "2027-02-28",
): Promise<UpcomingBirthday[]> {
  return (
    await answered<{ birthdays: UpcomingBirthday[] }>(
      call(family, member, "GET", `/api/v1/calendar/birthdays?from=${from}&to=${to}`),
    )
  ).birthdays;
}

async function items(
  family: Family,
  member: SignedInTestMember,
  from: string,
  to: string,
  extra = "",
): Promise<CalendarOccurrenceItem[]> {
  return (
    await answered<CalendarOccurrenceList>(
      call(family, member, "GET", `/api/v1/calendar/occurrences?from=${from}&to=${to}${extra}`),
    )
  ).occurrences;
}

async function setBirthday(
  family: Family,
  by: SignedInTestMember,
  of: SignedInTestMember,
  birthday: object | null,
): Promise<void> {
  await answered(
    call(family, by, "PATCH", `/api/v1/members/${of.member.id}/profile`, { birthday }),
  );
}

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(
    call(family, member, "POST", "/api/v1/calendar/events", payload),
    201,
  );
}

/** Grandma's birthday, made by hand: all day, yearly with no end. */
const grandma = {
  title: "Grandma",
  category: "birthday",
  allDay: true,
  start: "2026-04-10",
  end: "2026-04-10",
  repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
};

describe("profile birthdays", () => {
  it("show to a Child as a yearly all-day item with the age turned, and change with the profile", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      displayName: "Ewa",
    });
    const child = await test.makeSignedInMember({ role: "child" });
    await setBirthday(test, parent, parent, { day: 14, month: 7, year: 1990 });

    expect(await items(test, child, "2026-07-01", "2027-07-31")).toEqual([
      {
        kind: "birthday",
        id: `birthday-${parent.member.id}`,
        memberId: parent.member.id,
        displayName: "Ewa",
        date: "2026-07-14",
        allDay: true,
        start: "2026-07-14",
        end: "2026-07-14",
        turns: 36,
      },
      expect.objectContaining({ date: "2027-07-14", turns: 37 }),
    ]);
    // A date, the same in every zone.
    for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      expect(
        await items(test, child, "2026-07-14", "2026-07-14", `&timeZone=${zone}`),
      ).toMatchObject([{ kind: "birthday", date: "2026-07-14" }]);
    }
    expect(await birthdays(test, child)).toEqual([
      {
        source: "profile",
        id: `birthday-${parent.member.id}`,
        memberId: parent.member.id,
        displayName: "Ewa",
        date: "2026-07-14",
        turns: 36,
      },
    ]);
    // No calendar row is stored for it.
    expect(test.database.sqlite.prepare("SELECT count(*) AS n FROM calendar_events").get()).toEqual(
      { n: 0 },
    );

    await setBirthday(test, parent, parent, { day: 20, month: 7 });
    expect(await birthdays(test, child)).toMatchObject([{ date: "2026-07-20", turns: null }]);
  });

  it("fall on 28 February in a year without 29 February", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    await setBirthday(test, parent, parent, { day: 29, month: 2 });

    expect(await birthdays(test, parent, "2027-02-01", "2027-03-31")).toMatchObject([
      { date: "2027-02-28" },
    ]);
    expect(await birthdays(test, parent, "2028-02-01", "2028-03-31")).toMatchObject([
      { date: "2028-02-29" },
    ]);
  });

  it("are gone once the member is removed", async () => {
    const test = await newFamily();
    const admin = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await test.makeSignedInMember({ role: "child" });
    await setBirthday(test, admin, child, { day: 5, month: 5, year: 2016 });
    expect(await birthdays(test, admin)).toHaveLength(1);

    const removal = await call(test, admin, "DELETE", `/api/v1/members/${child.member.id}`);
    expect(removal.statusCode, removal.body).toBe(204);

    expect(await birthdays(test, admin)).toEqual([]);
    expect(await items(test, admin, "2026-05-01", "2026-05-31")).toEqual([]);
  });

  it("stay with only the events the member takes part in, where hand-made birthdays follow who takes part", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await test.makeSignedInMember({ role: "child" });
    await setBirthday(test, parent, child, { day: 10, month: 4 });
    await made(test, parent, grandma);
    await made(test, parent, { ...grandma, title: "Uncle", participants: [child.member.id] });

    const shown = async (extra: string): Promise<string[]> =>
      (await items(test, child, "2026-04-10", "2026-04-10", extra)).map((item) =>
        item.kind === "birthday" ? item.displayName : item.title,
      );
    expect(await shown("")).toHaveLength(3);
    expect(await shown("&takingPart=true")).toEqual([child.member.displayName, "Uncle"]);
  });
});

describe("hand-made birthdays", () => {
  it("show with the age turned when the year of birth is known, by date then name", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    const event = await made(test, parent, { ...grandma, birthYear: 1950 });
    expect(event).toMatchObject({ category: "birthday", birthYear: 1950 });
    await made(test, parent, { ...grandma, title: "Auntie" });

    expect(await birthdays(test, parent, "2026-04-01", "2027-04-30")).toEqual([
      {
        source: "event",
        eventId: expect.any(String),
        occurrence: "2026-04-10",
        title: "Auntie",
        date: "2026-04-10",
        turns: null,
      },
      {
        source: "event",
        eventId: event.id,
        occurrence: "2026-04-10",
        title: "Grandma",
        date: "2026-04-10",
        turns: 76,
      },
      expect.objectContaining({ title: "Auntie", date: "2027-04-10" }),
      expect.objectContaining({ title: "Grandma", date: "2027-04-10", turns: 77 }),
    ]);
    expect(await items(test, parent, "2026-04-10", "2026-04-10")).toMatchObject([
      { kind: "event", title: "Auntie", turns: null },
      { kind: "event", title: "Grandma", turns: 76 },
    ]);
  });

  it("are seen only by their owner when private", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    const other = await test.makeSignedInMember({ role: "parent" });
    await made(test, parent, { ...grandma, private: true });

    expect(await birthdays(test, parent)).toHaveLength(1);
    expect(await birthdays(test, other)).toEqual([]);
  });

  it("keep the year of birth through a split and drop it when they stop being a Birthday", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    const event = await made(test, parent, { ...grandma, birthYear: 1950 });

    const following = await answered<CalendarEvent>(
      call(test, parent, "PATCH", `/api/v1/calendar/events/${event.id}`, {
        scope: "following",
        occurrence: "2028-04-10",
        changes: { title: "Granny" },
      }),
    );
    expect(following).toMatchObject({ title: "Granny", birthYear: 1950 });
    const one = await answered<CalendarEvent>(
      call(test, parent, "PATCH", `/api/v1/calendar/events/${event.id}`, {
        scope: "this",
        occurrence: "2026-04-10",
        changes: { place: "Home" },
      }),
    );
    expect(one).toMatchObject({ changed: true, birthYear: 1950 });
    expect(
      await answered<CalendarEvent>(
        call(test, parent, "PATCH", `/api/v1/calendar/events/${event.id}`, {
          changes: { category: "anniversary" },
        }),
      ),
    ).toMatchObject({ category: "anniversary", birthYear: null });
  });

  it("refuse a year of birth on another category, before 1900 or after the start", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const payload of [
      { ...grandma, category: "event", birthYear: 1950 },
      { ...grandma, birthYear: 1899 },
      { ...grandma, birthYear: 2027 },
    ]) {
      expectProblem(
        await call(test, parent, "POST", "/api/v1/calendar/events", payload),
        400,
        problemTypes.birthYearNotAllowed,
      );
    }
    const event = await made(test, parent, { ...grandma, birthYear: 2026 });
    expectProblem(
      await call(test, parent, "PATCH", `/api/v1/calendar/events/${event.id}`, {
        changes: { category: "sport", birthYear: 2000 },
      }),
      400,
      problemTypes.birthYearNotAllowed,
    );
    expectProblem(
      await call(test, parent, "PATCH", `/api/v1/calendar/events/${event.id}`, {
        scope: "this",
        occurrence: "2027-04-10",
        changes: { birthYear: 2000 },
      }),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("the Upcoming birthdays route", () => {
  it("refuses a range that ends before it starts or is longer than 400 days", async () => {
    const test = await newFamily();
    const parent = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    for (const [from, to] of [
      ["2026-03-02", "2026-03-01"],
      ["2026-03-01", "2027-04-05"],
    ]) {
      expectProblem(
        await call(test, parent, "GET", `/api/v1/calendar/birthdays?from=${from}&to=${to}`),
        400,
        problemTypes.validationFailed,
      );
    }
    expect(await birthdays(test, parent, "2026-03-01", "2027-04-04")).toEqual([]);
  });

  it("answers module-switched-off while the calendar is off", async () => {
    const test = await newFamily();
    const admin = await test.makeSignedInMember({ role: "parent", isAdmin: true });
    await answered(
      call(test, admin, "PUT", `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`, { on: false }),
    );

    expectProblem(
      await call(test, admin, "GET", "/api/v1/calendar/birthdays?from=2026-03-01&to=2026-03-31"),
      404,
      problemTypes.moduleSwitchedOff,
    );
  });
});
