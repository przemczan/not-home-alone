import {
  CALENDAR_MODULE_KEY,
  outsideCalendarChangedEvent,
  problemTypes,
  type CalendarOccurrenceItem,
  type OutsideCalendar,
  type OutsideCalendarList,
  type Permission,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { pino } from "pino";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type { PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { ModuleDefinition, ModuleFactory } from "../../../../platform/modules/index.ts";
import type {
  OutgoingFetchRequest,
  OutgoingFetchResult,
} from "../../../../platform/outgoing-requests/outgoing-fetch.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { unreachableOutgoingFetch } from "../../../../test-support/unused-outgoing.ts";
import { createCalendarModule } from "../../calendar.module.ts";
import { calendarModule } from "../../index.ts";
import type { OutsideFile, OutsideOccurrence } from "../../ports/outside-file-reader.ts";

// Outside calendars through the API (docs/calendar/decisions/0014-outside-calendars.md), with the
// network and the file reader played by the test.

const NOW = "2026-03-01T09:00:00.000Z";
const CALENDARS_URL = "/api/v1/calendar/outside-calendars";
const SECRET_LINK = "https://school.example/feed/s3cret.ics";

const lesson: OutsideFile = {
  kind: "read",
  skipped: 2,
  occurrences: [
    {
      allDay: false,
      startsAt: new Date("2026-03-02T08:00:00.000Z"),
      endsAt: new Date("2026-03-02T09:30:00.000Z"),
      texts: { title: "Swimming", place: "Pool", description: "Bring a towel" },
    },
    {
      allDay: true,
      startDate: "2026-03-03",
      endDate: "2026-03-04",
      texts: { title: "School trip", place: "", description: "" },
    },
  ],
};

interface OutsideFamily extends Family {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  /** What the other server answers and what its file holds, which a test may change. */
  readonly outside: { answer: OutgoingFetchResult; file: OutsideFile };
  /** Called once, as the next live event of an outside calendar is sent. */
  readonly onNextChange: { run: (() => void) | undefined };
  readonly fetches: OutgoingFetchRequest[];
  readonly logLines: string[];
  /** The audience of each live event of an outside calendar. */
  readonly audiences: (PublishOptions["audience"] | undefined)[];
  definition(): ModuleDefinition;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

async function outsideFamily(): Promise<OutsideFamily> {
  const outside: OutsideFamily["outside"] = {
    answer: {
      kind: "fetched",
      body: Buffer.from("BEGIN:VCALENDAR"),
      validators: { etag: '"1"', lastModified: null },
    },
    file: lesson,
  };
  const fetches: OutgoingFetchRequest[] = [];
  const logLines: string[] = [];
  const audiences: OutsideFamily["audiences"] = [];
  const onNextChange: OutsideFamily["onNextChange"] = { run: undefined };
  let definition: ModuleDefinition | undefined;
  const calendar: ModuleFactory = (platform) => {
    definition = createCalendarModule(
      {
        ...platform,
        liveEvents: {
          publish(event, options) {
            platform.liveEvents.publish(event, options);
            if (event.type !== outsideCalendarChangedEvent.type) return;
            audiences.push(options.audience);
            const { run } = onNextChange;
            onNextChange.run = undefined;
            run?.();
          },
        },
      },
      { read: async () => outside.file },
    );
    return definition;
  };
  const family = await makeFamily({
    modules: [...instanceModules.filter((module) => module !== calendarModule), calendar],
    outgoingFetch: {
      ...unreachableOutgoingFetch,
      fetch: async (request) => {
        fetches.push(request);
        return outside.answer;
      },
    },
    logger: pino({ level: "trace" }, { write: (line: string) => logLines.push(line) }),
  });
  families.push(family);
  family.clock.set(NOW);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent" });
  const child = await family.makeSignedInMember({ role: "child" });
  return {
    ...family,
    admin,
    parent,
    child,
    outside,
    onNextChange,
    fetches,
    logLines,
    audiences,
    definition: () => {
      if (definition === undefined) throw new Error("The calendar module was not built");
      return definition;
    },
  };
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

async function setPermission(
  family: OutsideFamily,
  member: SignedInTestMember,
  permission: Permission,
  admin = family.admin,
): Promise<void> {
  const url = `/api/v1/members/${member.member.id}/permissions`;
  const payload = { permissions: { [CALENDAR_MODULE_KEY]: permission } };
  expect((await call(family, admin, "PUT", url, payload)).statusCode).toBe(200);
}

/** Runs what waits, and what is due, as the hourly chore does. */
async function runChore(family: OutsideFamily): Promise<void> {
  await family.definition().hourlyChores?.[0]?.run();
}

async function add(
  family: OutsideFamily,
  member: SignedInTestMember,
  fields: object = {},
): Promise<OutsideCalendar> {
  const payload = { link: SECRET_LINK, name: "School", colour: "teal", ...fields };
  const response = await call(family, member, "POST", CALENDARS_URL, payload);
  expect(response.statusCode, response.body).toBe(201);
  await runChore(family);
  return response.json<OutsideCalendar>();
}

async function listed(
  family: OutsideFamily,
  member: SignedInTestMember,
): Promise<OutsideCalendar[]> {
  const response = await call(family, member, "GET", CALENDARS_URL);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<OutsideCalendarList>().calendars;
}

async function occurrences(
  family: OutsideFamily,
  member: SignedInTestMember,
  extra = "&outside=true",
  days = "from=2026-03-01&to=2026-03-07",
): Promise<CalendarOccurrenceItem[]> {
  const url = `/api/v1/calendar/occurrences?${days}${extra}`;
  const response = await call(family, member, "GET", url);
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ occurrences: CalendarOccurrenceItem[] }>().occurrences;
}

describe("outside calendars", () => {
  it("shows an added calendar's events only when asked, on the requested zone's clock", async () => {
    const family = await outsideFamily();
    const { id } = await add(family, family.parent);

    expect(await occurrences(family, family.child, "")).toEqual([]);
    expect(await occurrences(family, family.child, "&outside=true&takingPart=true")).toEqual([]);
    expect(
      await occurrences(family, family.child, "&outside=true&timeZone=Europe/Warsaw"),
    ).toMatchObject([
      {
        kind: "outside",
        calendarId: id,
        title: "Swimming",
        place: "Pool",
        description: "Bring a towel",
        start: "2026-03-02T09:00",
        end: "2026-03-02T10:30",
        timeZone: "Europe/Warsaw",
        startsAt: "2026-03-02T08:00:00.000Z",
      },
      {
        kind: "outside",
        title: "School trip",
        allDay: true,
        start: "2026-03-03",
        end: "2026-03-04",
        timeZone: null,
        startsAt: null,
      },
    ]);
    const lastDay = "from=2026-03-04&to=2026-03-04";
    expect(await occurrences(family, family.child, "&outside=true", lastDay)).toHaveLength(1);
    expect(await listed(family, family.child)).toEqual([
      expect.objectContaining({
        id,
        name: "School",
        lastUpdatedAt: NOW,
        error: null,
        skippedEvents: 2,
        refreshing: false,
      }),
    ]);
    const search = await call(
      family,
      family.child,
      "GET",
      "/api/v1/calendar/search?query=Swimming",
    );
    expect(search.body).not.toContain("Pool");
  });

  it("shows nothing beyond 1 year back and 2 years ahead", async () => {
    const family = await outsideFamily();
    family.outside.file = {
      kind: "read",
      skipped: 0,
      occurrences: ["2025-02-28", "2025-03-01", "2028-03-01", "2028-03-02"].map(allDayOn),
    };
    await add(family, family.parent);

    const titles = async (days: string) =>
      (await occurrences(family, family.parent, "&outside=true", days)).map((item) =>
        item.kind === "outside" ? item.title : item.kind,
      );
    expect(await titles("from=2025-02-20&to=2025-03-10")).toEqual(["2025-03-01"]);
    expect(await titles("from=2028-02-20&to=2028-03-10")).toEqual(["2028-03-01"]);
  });

  it("keeps a private calendar and its live events to its owner", async () => {
    const family = await outsideFamily();
    const { id } = await add(family, family.parent, { private: true });

    expect(await listed(family, family.admin)).toEqual([]);
    expect(await occurrences(family, family.admin)).toEqual([]);
    const removal = await call(family, family.admin, "DELETE", `${CALENDARS_URL}/${id}`);
    expect(removal.statusCode).toBe(404);
    expect(await occurrences(family, family.parent)).toHaveLength(2);
    const ownerOnly = { kind: "members", memberIds: [family.parent.member.id] };
    expect(family.audiences.length).toBeGreaterThan(1);
    for (const audience of family.audiences) expect(audience).toEqual(ownerOnly);

    const shared = await call(family, family.parent, "POST", `${CALENDARS_URL}/${id}/share`);
    expect(shared.json()).toMatchObject({ private: false });
    expect(await occurrences(family, family.admin)).toHaveLength(2);
  });

  it("holds each change to who may make it", async () => {
    const family = await outsideFamily();
    const { admin, parent, child } = family;
    const added = { link: SECRET_LINK, name: "School", colour: "teal" };
    expect((await call(family, child, "POST", CALENDARS_URL, added)).statusCode).toBe(403);

    await setPermission(family, child, "edit");
    const url = `${CALENDARS_URL}/${(await add(family, parent)).id}`;
    const recoloured = await call(family, child, "PATCH", url, { colour: "pink" });
    expect(recoloured.json()).toMatchObject({ colour: "pink", name: "School" });
    const newLink = { link: "https://new.example/a.ics" };
    expect((await call(family, child, "PATCH", url, newLink)).statusCode).toBe(403);
    expect((await call(family, admin, "PATCH", url, newLink)).statusCode).toBe(403);
    expect((await call(family, child, "DELETE", url)).statusCode).toBe(403);
    expect((await call(family, parent, "PATCH", url, newLink)).statusCode).toBe(200);

    const leaving = await call(family, admin, "DELETE", `/api/v1/members/${parent.member.id}`);
    expect(leaving.statusCode).toBe(204);
    expect((await call(family, child, "PATCH", url, newLink)).statusCode).toBe(403);
    expect((await call(family, admin, "PATCH", url, newLink)).statusCode).toBe(200);
    expect((await call(family, admin, "DELETE", url)).statusCode).toBe(204);
    expect(await listed(family, admin)).toEqual([]);
  });

  it("hides a calendar from the member alone", async () => {
    const family = await outsideFamily();
    const { id } = await add(family, family.parent);
    const url = `${CALENDARS_URL}/${id}/hidden`;

    const hidden = await call(family, family.child, "PUT", url, { hidden: true });
    expect(hidden.json()).toMatchObject({ hidden: true });
    expect(await occurrences(family, family.child)).toEqual([]);
    expect(await occurrences(family, family.parent)).toHaveLength(2);

    await call(family, family.child, "PUT", url, { hidden: false });
    expect(await occurrences(family, family.child)).toHaveLength(2);
  });

  it("refuses a link the server doesn't fetch, and a 21st calendar", async () => {
    const family = await outsideFamily();
    const added = { link: "http://school.example/a.ics", name: "School", colour: "teal" };
    const refused = await call(family, family.parent, "POST", CALENDARS_URL, added);
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ type: problemTypes.outsideCalendarLinkNotAllowed });

    for (let count = 0; count < 20; count += 1) await add(family, family.parent);
    const oneMore = { ...added, link: SECRET_LINK };
    const tooMany = await call(family, family.parent, "POST", CALENDARS_URL, oneMore);
    expect(tooMany.statusCode).toBe(409);
    expect(tooMany.json()).toMatchObject({ type: problemTypes.tooManyOutsideCalendars });
  });

  it("never answers, logs or stores the link readably", async () => {
    const family = await outsideFamily();
    family.outside.answer = { kind: "failed", reason: "unreachable" };
    await add(family, family.parent);
    const answer = await call(family, family.parent, "GET", CALENDARS_URL);

    expect(answer.body).not.toContain("s3cret");
    expect(family.logLines.join("")).toContain("An outside calendar wasn't refreshed");
    expect(family.logLines.join("")).not.toMatch(/s3cret|school\.example/);
    const row = family.database.sqlite
      .prepare("SELECT CAST(sealed_link AS TEXT) AS link FROM calendar_outside_calendars")
      .get();
    expect(JSON.stringify(row)).not.toContain("s3cret");
  });
});

describe("refreshing outside calendars", () => {
  it("keeps the last good copy when a refresh fails, and says why", async () => {
    const family = await outsideFamily();
    await add(family, family.parent);
    family.clock.advance({ minutes: 60 });

    family.outside.answer = { kind: "failed", reason: "too-large" };
    await runChore(family);
    expect(await listed(family, family.parent)).toMatchObject([
      { error: "file-too-large", lastUpdatedAt: NOW, skippedEvents: 2 },
    ]);
    expect(await occurrences(family, family.parent)).toHaveLength(2);
  });

  it("fetches hourly, only what changed, and everything again after 30 days or in a new zone", async () => {
    const family = await outsideFamily();
    await add(family, family.parent);
    const lastEtag = () => family.fetches.at(-1)?.validators.etag;
    family.outside.answer = { kind: "not-modified" };

    // As after a restart: tried just now, so not due.
    await runChore(family);
    expect(family.fetches).toHaveLength(1);

    family.clock.advance({ minutes: 60 });
    await runChore(family);
    expect(family.fetches).toHaveLength(2);
    expect(lastEtag()).toBe('"1"');

    family.clock.advance({ days: 31 });
    await runChore(family);
    expect(lastEtag()).toBeNull();

    family.outside.answer = {
      kind: "fetched",
      body: Buffer.from(""),
      validators: { etag: '"2"', lastModified: null },
    };
    family.clock.advance({ minutes: 60 });
    await runChore(family);
    family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Asia/Tokyo");
    family.clock.advance({ minutes: 60 });
    await runChore(family);
    expect(lastEtag()).toBeNull();
    family.clock.advance({ minutes: 60 });
    await runChore(family);
    expect(lastEtag()).toBe('"2"');
  });

  it("fetches nothing while the calendar is off, nor a private one its owner can't see", async () => {
    const family = await outsideFamily();
    await add(family, family.parent, { private: true });
    await setPermission(family, family.parent, "none");
    family.clock.advance({ minutes: 60 });
    await runChore(family);
    expect(family.fetches).toHaveLength(1);

    // An hour later the admin's sign-in is no longer recent.
    const admin = await family.signInWithTotp(
      family.admin.member.username,
      family.admin.secondFactor?.setupKey ?? "",
    );
    await setPermission(family, family.parent, "edit", admin);
    const url = `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`;
    expect((await call(family, admin, "PUT", url, { on: false })).statusCode).toBeLessThan(300);
    await runChore(family);
    expect(family.fetches).toHaveLength(1);
    expect((await call(family, admin, "PUT", url, { on: true })).statusCode).toBeLessThan(300);
    await runChore(family);
    expect(family.fetches).toHaveLength(2);
  });

  it("still refreshes what is asked for just as the queue empties", async () => {
    const family = await outsideFamily();
    await add(family, family.parent);
    family.clock.advance({ minutes: 60 });
    let askedLast: Promise<void> | undefined;
    family.onNextChange.run = () => {
      family.clock.advance({ minutes: 60 });
      queueMicrotask(() => {
        askedLast = runChore(family);
      });
    };
    await runChore(family);
    await askedLast;
    expect(family.fetches).toHaveLength(3);
    expect(await listed(family, family.parent)).toMatchObject([{ refreshing: false }]);
  });

  it("refreshes on request, limited for each calendar", async () => {
    const family = await outsideFamily();
    const url = `${CALENDARS_URL}/${(await add(family, family.parent)).id}/refresh`;
    const statuses: number[] = [];
    for (let count = 0; count < 3; count += 1) {
      statuses.push((await call(family, family.parent, "POST", url)).statusCode);
      await runChore(family);
    }
    expect(statuses).toEqual([202, 202, 429]);
    expect(family.fetches).toHaveLength(3);
  });
});

describe("outside calendars' end", () => {
  it("deletes a removed member's private ones and keeps their shared ones", async () => {
    const family = await outsideFamily();
    await add(family, family.parent, { name: "Shared" });
    await add(family, family.parent, { name: "Private", private: true });

    await call(family, family.admin, "DELETE", `/api/v1/members/${family.parent.member.id}`);

    expect(namesKept(family)).toEqual(["Shared"]);
    expect(await listed(family, family.admin)).toMatchObject([
      { name: "Shared", owner: { removed: true } },
    ]);
    expect(await occurrences(family, family.admin)).toHaveLength(2);
  });

  it("deletes them all with the calendar's data", async () => {
    const family = await outsideFamily();
    const { id } = await add(family, family.parent);
    await call(family, family.child, "PUT", `${CALENDARS_URL}/${id}/hidden`, { hidden: true });

    family.database.db.transaction((tx) => {
      family.definition().deleteData({ tx, familyId: family.familyId });
    });

    expect(namesKept(family)).toEqual([]);
  });
});

function namesKept(family: Family): unknown[] {
  return family.database.sqlite
    .prepare("SELECT name FROM calendar_outside_calendars ORDER BY name")
    .pluck()
    .all();
}

function allDayOn(date: string): OutsideOccurrence {
  const texts = { title: date, place: "", description: "" };
  return { allDay: true, startDate: date, endDate: date, texts };
}
