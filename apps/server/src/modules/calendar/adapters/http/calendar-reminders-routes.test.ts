import {
  CALENDAR_MODULE_KEY,
  problemTypes,
  type CalendarEvent,
  type CalendarReminderSettings,
  type OwnReminders,
  type Permission,
} from "@nothomealone/contracts";
import { asc, eq } from "drizzle-orm";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { reminders } from "../../../../platform/database/schema.ts";
import type { ModuleDefinition, ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { calendarModule } from "../../index.ts";
import { calendarEventMemberReminders, calendarReminderSettings } from "../sqlite/schema.ts";

/** The fake clock's now: Sunday 2027-01-10, 11:00 in Warsaw, the family's time zone (UTC+1). */
const NOW = "2027-01-10T10:00:00.000Z";
const EVENT_REMINDER = `${CALENDAR_MODULE_KEY}.event-reminder`;
const BIRTHDAY_REMINDER = `${CALENDAR_MODULE_KEY}.birthday-reminder`;

/** What the test can make fail, to see a change's transaction roll back. */
interface Failing {
  /** Whether storing a reminder throws. */
  replace: boolean;
}

interface ReminderFamily extends Family {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  readonly failing: Failing;
  /** The calendar module as the app built it. */
  definition(): ModuleDefinition;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family in Europe/Warsaw on the clock of {@link NOW}: an admin, a Parent and a Child, none with
 * a zone of their own. Its calendar stores reminders through a port the test can make throw.
 */
async function reminderFamily(): Promise<ReminderFamily> {
  const failing: Failing = { replace: false };
  let definition: ModuleDefinition | undefined;
  const calendar: ModuleFactory = (platform) => {
    definition = calendarModule({
      ...platform,
      reminders: {
        ...platform.reminders,
        replaceForItem(tx, replacement) {
          if (failing.replace) throw new Error("Storing the reminder failed");
          platform.reminders.replaceForItem(tx, replacement);
        },
      },
    });
    return definition;
  };
  const others = instanceModules.filter((module) => module !== calendarModule);
  const family = await makeFamily({ modules: [...others, calendar] });
  families.push(family);
  family.clock.set(NOW);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Ewa" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  // The first admin's set-up sets the family's zone to UTC.
  family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Europe/Warsaw");
  return {
    ...family,
    admin,
    parent,
    child,
    failing,
    definition: () => {
      if (definition === undefined) throw new Error("The calendar module was not built");
      return definition;
    },
  };
}

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

async function call(
  family: Family,
  member: SignedInTestMember,
  method: Method,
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

async function noContent(response: Promise<InjectResponse>): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(204);
}

async function expectValidationFailed(response: Promise<InjectResponse>): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(400);
  expect(answer.json<{ type: string }>().type).toBe(problemTypes.validationFailed);
}

const eventsUrl = "/api/v1/calendar/events";
const settingsUrl = "/api/v1/calendar/reminder-settings";
const myRemindersUrl = (eventId: string, occurrence?: string) =>
  `${eventsUrl}/${eventId}/my-reminders${occurrence === undefined ? "" : `?occurrence=${occurrence}`}`;

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, member, "POST", eventsUrl, payload), 201);
}

async function changed(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  payload: object,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, member, "PATCH", `${eventsUrl}/${eventId}`, payload));
}

async function setOwn(
  family: Family,
  member: SignedInTestMember,
  eventId: string,
  choices: object[],
): Promise<OwnReminders> {
  return answered<OwnReminders>(call(family, member, "PUT", myRemindersUrl(eventId), { choices }));
}

async function setSettings(
  family: Family,
  member: SignedInTestMember,
  settings: CalendarReminderSettings,
): Promise<CalendarReminderSettings> {
  return answered<CalendarReminderSettings>(call(family, member, "PUT", settingsUrl, settings));
}

async function setBirthday(
  family: ReminderFamily,
  of: SignedInTestMember,
  birthday: object | null,
): Promise<void> {
  await answered(
    call(family, family.admin, "PATCH", `/api/v1/members/${of.member.id}/profile`, { birthday }),
  );
}

async function setPermission(
  family: ReminderFamily,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, family.admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [CALENDAR_MODULE_KEY]: permission },
    }),
  );
}

const defaults: CalendarReminderSettings = {
  timed: { minutesBefore: 60 },
  allDay: { daysBefore: 1, time: "18:00" },
  birthdays: { daysBefore: 0, time: "08:00" },
};

/** Tuesday 12 January, 18:00 to 19:00 in Warsaw: reminded by default at 17:00, 16:00 UTC. */
const dentist = {
  title: "Dentist",
  allDay: false,
  start: "2027-01-12T18:00",
  end: "2027-01-12T19:00",
};
const DENTIST_DEFAULT = "2027-01-12T16:00:00.000Z";

/** All day on Tuesday 12 January: reminded by default the day before at 18:00 in Warsaw. */
const trip = { title: "Trip", allDay: true, start: "2027-01-12", end: "2027-01-12" };
const TRIP_DEFAULT = "2027-01-11T17:00:00.000Z";

/** Five daily breakfasts from Monday 11 January at 08:00 in Warsaw (07:00 UTC). */
const breakfast = {
  title: "Breakfast",
  allDay: false,
  start: "2027-01-11T08:00",
  end: "2027-01-11T08:30",
  repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 5 } },
};

/** Grandma's birthday, all day on Friday 15 January, yearly: on the day at 08:00 in Warsaw. */
const grandma = {
  title: "Grandma",
  category: "birthday",
  allDay: true,
  start: "2027-01-15",
  end: "2027-01-15",
  repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
};
const GRANDMA_DEFAULT = "2027-01-15T07:00:00.000Z";

interface ReminderRow {
  readonly itemId: string;
  readonly memberId: string;
  readonly type: string;
  readonly moment: string;
  readonly params: unknown;
  readonly link: string | null;
}

/** Every stored reminder of the calendar, earliest first. */
function rowsOf(family: Family): ReminderRow[] {
  return family.database.db
    .select()
    .from(reminders)
    .where(eq(reminders.moduleKey, CALENDAR_MODULE_KEY))
    .orderBy(asc(reminders.moment), asc(reminders.memberId), asc(reminders.itemId))
    .all()
    .map((row) => ({
      itemId: row.itemId,
      memberId: row.memberId,
      type: row.type,
      moment: row.moment.toISOString(),
      params: row.params === null ? null : JSON.parse(row.params),
      link: row.link,
    }));
}

/** The stored reminders of one item, as [member, moment] pairs, earliest first. */
function remindersOf(family: Family, itemId: string): [string, string][] {
  return rowsOf(family)
    .filter((row) => row.itemId === itemId)
    .map((row) => [row.memberId, row.moment]);
}

/** The member's own reminders rows, as [event, member, choices]. */
function ownRows(family: Family): [string, string, unknown][] {
  return family.database.db
    .select()
    .from(calendarEventMemberReminders)
    .orderBy(asc(calendarEventMemberReminders.eventId), asc(calendarEventMemberReminders.memberId))
    .all()
    .map((row) => [row.eventId, row.memberId, row.choices]);
}

function settingRows(family: Family): string[] {
  return family.database.db
    .select({ memberId: calendarReminderSettings.memberId })
    .from(calendarReminderSettings)
    .orderBy(asc(calendarReminderSettings.memberId))
    .all()
    .map((row) => row.memberId);
}

function sorted<Item>(items: Item[]): Item[] {
  return items.toSorted((one, other) => JSON.stringify(one).localeCompare(JSON.stringify(other)));
}

const birthdayItem = (member: SignedInTestMember) => `birthday-${member.member.id}`;

describe("an event's reminders", () => {
  it("are stored for each participant at their default when the event is made, and for nobody else", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;

    const timed = await made(family, parent, { ...dentist, participants: [child.member.id] });
    const allDay = await made(family, parent, { ...trip, participants: [child.member.id] });
    await made(family, parent, { ...dentist, title: "Nobody's" });

    expect(rowsOf(family)).toEqual([
      {
        itemId: allDay.id,
        memberId: child.member.id,
        type: EVENT_REMINDER,
        moment: TRIP_DEFAULT,
        params: { context: "allDay", event: "Trip", date: Date.UTC(2027, 0, 12) },
        link: `/calendar/events/${allDay.id}`,
      },
      {
        itemId: timed.id,
        memberId: child.member.id,
        type: EVENT_REMINDER,
        moment: DENTIST_DEFAULT,
        params: { context: "timed", event: "Dentist", date: Date.UTC(2027, 0, 12), time: "18:00" },
        link: `/calendar/events/${timed.id}`,
      },
    ]);
  });

  it("of a Birthday event remind every member, as a birthday, at the next occurrence", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;

    const event = await made(family, parent, grandma);

    const rows = rowsOf(family);
    expect(sorted(rows.map((row) => row.memberId))).toEqual(
      sorted([admin.member.id, parent.member.id, child.member.id]),
    );
    for (const row of rows) {
      expect(row).toEqual({
        itemId: event.id,
        memberId: row.memberId,
        type: BIRTHDAY_REMINDER,
        moment: GRANDMA_DEFAULT,
        params: { context: "event", event: "Grandma", date: Date.UTC(2027, 0, 15) },
        link: `/calendar/events/${event.id}?at=2027-01-15`,
      });
    }
  });

  it("of a private event remind its owner alone, and everyone once it is shared", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;

    const event = await made(family, parent, { ...grandma, private: true });
    const own = await made(family, parent, {
      ...dentist,
      private: true,
      participants: [parent.member.id],
    });

    expect(remindersOf(family, event.id)).toEqual([[parent.member.id, GRANDMA_DEFAULT]]);
    expect(remindersOf(family, own.id)).toEqual([[parent.member.id, DENTIST_DEFAULT]]);

    await answered(call(family, parent, "POST", `${eventsUrl}/${event.id}/share`));

    expect(sorted(remindersOf(family, event.id))).toEqual(
      sorted([
        [admin.member.id, GRANDMA_DEFAULT],
        [parent.member.id, GRANDMA_DEFAULT],
        [child.member.id, GRANDMA_DEFAULT],
      ]),
    );
  });

  it("follow a change to who takes part", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });

    await changed(family, parent, event.id, {
      changes: { participants: [admin.member.id, parent.member.id] },
    });
    expect(sorted(remindersOf(family, event.id))).toEqual(
      sorted([
        [admin.member.id, DENTIST_DEFAULT],
        [parent.member.id, DENTIST_DEFAULT],
      ]),
    );

    await changed(family, parent, event.id, { changes: { participants: [] } });
    expect(remindersOf(family, event.id)).toEqual([]);
  });

  it("follow the category to and from Birthday", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...trip, participants: [child.member.id] });

    await changed(family, parent, event.id, { changes: { category: "birthday" } });
    const asBirthday = rowsOf(family);
    expect(asBirthday).toHaveLength(3);
    for (const row of asBirthday) {
      expect(row).toMatchObject({
        type: BIRTHDAY_REMINDER,
        moment: "2027-01-12T07:00:00.000Z",
        params: { context: "event", event: "Trip" },
      });
    }

    await changed(family, parent, event.id, { changes: { category: "sport" } });
    expect(rowsOf(family)).toEqual([
      expect.objectContaining({
        memberId: child.member.id,
        type: EVENT_REMINDER,
        moment: TRIP_DEFAULT,
      }),
    ]);
  });

  it("move with a change to the whole series", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    expect(rowsOf(family)).toEqual([
      expect.objectContaining({
        memberId: child.member.id,
        moment: "2027-01-11T06:00:00.000Z",
        link: `/calendar/events/${event.id}?at=${encodeURIComponent("2027-01-11T08:00")}`,
      }),
    ]);

    await changed(family, parent, event.id, {
      scope: "series",
      changes: { start: "2027-01-11T09:00", end: "2027-01-11T09:30" },
    });

    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-11T07:00:00.000Z"]]);
  });

  it("move with a change to one occurrence, the series' key kept", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });

    await changed(family, parent, event.id, {
      scope: "this",
      occurrence: "2027-01-11T08:00",
      changes: { start: "2027-01-11T10:00", end: "2027-01-11T10:30" },
    });

    expect(rowsOf(family)).toEqual([
      expect.objectContaining({
        itemId: event.id,
        memberId: child.member.id,
        moment: "2027-01-11T08:00:00.000Z",
        params: expect.objectContaining({ time: "10:00" }),
        link: `/calendar/events/${event.id}?at=${encodeURIComponent("2027-01-11T08:00")}`,
      }),
    ]);

    // Moved after the next one, the next one reminds first.
    await changed(family, parent, event.id, {
      scope: "this",
      occurrence: "2027-01-11T08:00",
      changes: { start: "2027-01-12T12:00", end: "2027-01-12T12:30" },
    });
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-12T06:00:00.000Z"]]);
  });

  it("are copied with every member's own to the new series when this and following change, and both re-timed", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 15 }]);
    await setOwn(family, admin, event.id, [{ minutesBefore: 5 }]);

    const following = await changed(family, parent, event.id, {
      scope: "following",
      occurrence: "2027-01-13T08:00",
      changes: { title: "Late breakfast", start: "2027-01-13T09:00", end: "2027-01-13T09:30" },
    });

    expect(following.id).not.toBe(event.id);
    expect(sorted(ownRows(family))).toEqual(
      sorted([
        [event.id, admin.member.id, [{ minutesBefore: 5 }]],
        [event.id, child.member.id, [{ minutesBefore: 15 }]],
        [following.id, admin.member.id, [{ minutesBefore: 5 }]],
        [following.id, child.member.id, [{ minutesBefore: 15 }]],
      ]),
    );
    expect(sorted(remindersOf(family, event.id))).toEqual(
      sorted([
        [admin.member.id, "2027-01-11T06:55:00.000Z"],
        [child.member.id, "2027-01-11T06:45:00.000Z"],
      ]),
    );
    expect(sorted(remindersOf(family, following.id))).toEqual(
      sorted([
        [admin.member.id, "2027-01-13T07:55:00.000Z"],
        [child.member.id, "2027-01-13T07:45:00.000Z"],
      ]),
    );
    expect(rowsOf(family).find((row) => row.itemId === following.id)?.params).toMatchObject({
      event: "Late breakfast",
    });
  });

  it("move past an occurrence deleted alone", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 30 }]);

    await noContent(
      call(
        family,
        parent,
        "DELETE",
        `${eventsUrl}/${event.id}?scope=this&occurrence=2027-01-11T08:00`,
      ),
    );

    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-12T06:30:00.000Z"]]);
    expect(ownRows(family)).toEqual([[event.id, child.member.id, [{ minutesBefore: 30 }]]]);
  });

  it("go when this and following are deleted and nothing after now is left", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 30 }]);
    family.clock.set("2027-01-11T12:00:00.000Z");

    await noContent(
      call(
        family,
        parent,
        "DELETE",
        `${eventsUrl}/${event.id}?scope=following&occurrence=2027-01-12T08:00`,
      ),
    );

    // The series still holds Monday's, which is past: its own reminders stay with it.
    expect(remindersOf(family, event.id)).toEqual([]);
    expect(ownRows(family)).toEqual([[event.id, child.member.id, [{ minutesBefore: 30 }]]]);
  });

  it("go with every member's own reminders when the whole series is deleted", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    const other = await made(family, parent, { ...dentist, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 30 }]);
    await setOwn(family, admin, event.id, [{ minutesBefore: 5 }]);

    await noContent(call(family, parent, "DELETE", `${eventsUrl}/${event.id}?scope=series`));

    expect(rowsOf(family).map((row) => row.itemId)).toEqual([other.id]);
    expect(ownRows(family)).toEqual([]);
  });

  it("go with the event when a single event is deleted", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });
    await setOwn(family, parent, event.id, [{ minutesBefore: 10 }]);

    await noContent(call(family, parent, "DELETE", `${eventsUrl}/${event.id}`));

    expect(rowsOf(family)).toEqual([]);
    expect(ownRows(family)).toEqual([]);
  });
});

describe("a member's own reminders", () => {
  it("replace their default with the earliest of up to 3, one row per member and event", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });

    const answer = await setOwn(family, child, event.id, [
      { minutesBefore: 5 },
      { minutesBefore: 1440 },
      { minutesBefore: 0 },
    ]);

    expect(answer).toEqual({
      own: [{ minutesBefore: 5 }, { minutesBefore: 1440 }, { minutesBefore: 0 }],
      kind: "timed",
      effective: {
        source: "own",
        choices: [{ minutesBefore: 5 }, { minutesBefore: 1440 }, { minutesBefore: 0 }],
      },
    });
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-11T17:00:00.000Z"]]);
  });

  it("turn the reminders off with none, and back to the default once reset", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });

    expect(await setOwn(family, child, event.id, [])).toEqual({
      own: [],
      kind: "timed",
      effective: { source: "own", choices: [] },
    });
    expect(remindersOf(family, event.id)).toEqual([]);
    expect(ownRows(family)).toEqual([[event.id, child.member.id, []]]);

    expect(
      await answered<OwnReminders>(call(family, child, "DELETE", myRemindersUrl(event.id))),
    ).toEqual({
      own: null,
      kind: "timed",
      effective: { source: "default", choices: [{ minutesBefore: 60 }] },
    });
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, DENTIST_DEFAULT]]);
    expect(ownRows(family)).toEqual([]);
  });

  it("remind a member who doesn't take part, without touching anyone else's", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...trip, participants: [child.member.id] });
    await setOwn(family, parent, event.id, [{ daysBefore: 0, time: "07:30" }]);

    await setOwn(family, admin, event.id, [{ daysBefore: 1, time: "09:00" }]);

    expect(sorted(remindersOf(family, event.id))).toEqual(
      sorted([
        [admin.member.id, "2027-01-11T08:00:00.000Z"],
        [parent.member.id, "2027-01-12T06:30:00.000Z"],
        [child.member.id, TRIP_DEFAULT],
      ]),
    );
    expect(sorted(ownRows(family))).toEqual(
      sorted([
        [event.id, admin.member.id, [{ daysBefore: 1, minute: 9 * 60 }]],
        [event.id, parent.member.id, [{ daysBefore: 0, minute: 7 * 60 + 30 }]],
      ]),
    );
  });

  it("left out of an occurrence of the other kind give it the default of its kind", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...breakfast, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 15 }]);

    await changed(family, parent, event.id, {
      scope: "this",
      occurrence: "2027-01-11T08:00",
      changes: { allDay: true, start: "2027-01-11", end: "2027-01-11" },
    });

    // Monday's is all day now: the child's own are minutes, so their all-day default applies,
    // the day before at 18:00, before Tuesday's 15 minutes before.
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-10T17:00:00.000Z"]]);
    expect(
      await answered<OwnReminders>(
        call(family, child, "GET", myRemindersUrl(event.id, "2027-01-11T08:00")),
      ),
    ).toEqual({
      own: [{ minutesBefore: 15 }],
      kind: "allDay",
      effective: { source: "default", choices: [{ daysBefore: 1, time: "18:00" }] },
    });
  });
});

describe("a member's reminder settings", () => {
  it("re-time only their own reminders of every event and birthday", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const timed = await made(family, parent, {
      ...dentist,
      participants: [parent.member.id, child.member.id],
    });
    const allDay = await made(family, parent, { ...trip, participants: [child.member.id] });
    const owned = await made(family, parent, {
      ...dentist,
      title: "Own",
      participants: [child.member.id],
    });
    await setOwn(family, child, owned.id, [{ minutesBefore: 5 }]);
    const birthday = await made(family, parent, grandma);
    await setBirthday(family, parent, { day: 20, month: 1, year: 1990 });

    await setSettings(family, child, {
      timed: { minutesBefore: 15 },
      allDay: { daysBefore: 0, time: "07:30" },
      birthdays: null,
    });

    expect(sorted(remindersOf(family, timed.id))).toEqual(
      sorted([
        [parent.member.id, DENTIST_DEFAULT],
        [child.member.id, "2027-01-12T16:45:00.000Z"],
      ]),
    );
    expect(remindersOf(family, allDay.id)).toEqual([[child.member.id, "2027-01-12T06:30:00.000Z"]]);
    expect(remindersOf(family, owned.id)).toEqual([[child.member.id, "2027-01-12T16:55:00.000Z"]]);
    expect(remindersOf(family, birthday.id).map(([member]) => member)).not.toContain(
      child.member.id,
    );
    expect(remindersOf(family, birthdayItem(parent)).map(([member]) => member)).not.toContain(
      child.member.id,
    );
    expect(remindersOf(family, birthdayItem(parent))).toHaveLength(2);

    // An event made after uses them too.
    const later = await made(family, parent, { ...dentist, participants: [child.member.id] });
    expect(remindersOf(family, later.id)).toEqual([[child.member.id, "2027-01-12T16:45:00.000Z"]]);
  });

  it("re-time a member's day reminders when their own zone changes, and back", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const timed = await made(family, parent, { ...dentist, participants: [child.member.id] });
    const allDay = await made(family, parent, { ...trip, participants: [child.member.id] });
    await setBirthday(family, parent, { day: 20, month: 1 });

    await answered(
      call(family, child, "PATCH", "/api/v1/account/profile", { timeZone: "America/New_York" }),
    );

    // 18:00 in New York (UTC-5) the day before; a timed event's start stays on its own clock.
    expect(remindersOf(family, allDay.id)).toEqual([[child.member.id, "2027-01-11T23:00:00.000Z"]]);
    expect(remindersOf(family, timed.id)).toEqual([[child.member.id, DENTIST_DEFAULT]]);
    expect(
      remindersOf(family, birthdayItem(parent)).filter(([member]) => member === child.member.id),
    ).toEqual([[child.member.id, "2027-01-20T13:00:00.000Z"]]);
    expect(rowsOf(family).find((row) => row.itemId === timed.id)?.params).toMatchObject({
      time: "12:00",
    });

    await answered(call(family, child, "PATCH", "/api/v1/account/profile", { timeZone: null }));
    expect(remindersOf(family, allDay.id)).toEqual([[child.member.id, TRIP_DEFAULT]]);
  });

  it("re-time every member following the family's zone when it changes", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const allDay = await made(family, parent, { ...trip, participants: [child.member.id] });

    await answered(
      call(family, admin, "PUT", "/api/v1/settings/family", {
        name: "Kowalscy",
        timeZone: "Asia/Tokyo",
      }),
    );

    // 18:00 in Tokyo (UTC+9) the day before.
    expect(remindersOf(family, allDay.id)).toEqual([[child.member.id, "2027-01-11T09:00:00.000Z"]]);
  });
});

describe("profile birthdays' reminders", () => {
  it("remind every member on the day at 08:00 on their own clock, and follow the birthday", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;

    await setBirthday(family, child, { day: 20, month: 1, year: 2015 });

    const rows = rowsOf(family);
    expect(sorted(rows.map((row) => row.memberId))).toEqual(
      sorted([admin.member.id, parent.member.id, child.member.id]),
    );
    for (const row of rows) {
      expect(row).toEqual({
        itemId: birthdayItem(child),
        memberId: row.memberId,
        type: BIRTHDAY_REMINDER,
        moment: "2027-01-20T07:00:00.000Z",
        params: { context: "birthdayAge", name: "Ola", date: Date.UTC(2027, 0, 20), age: 12 },
        link: `/members/${child.member.id}`,
      });
    }

    await setBirthday(family, child, { day: 2, month: 1 });
    expect(rowsOf(family)).toHaveLength(3);
    for (const row of rowsOf(family)) {
      expect(row).toMatchObject({
        moment: "2028-01-02T07:00:00.000Z",
        params: { context: "birthday", name: "Ola", date: Date.UTC(2028, 0, 2) },
      });
    }

    await setBirthday(family, child, null);
    expect(rowsOf(family)).toEqual([]);
  });

  it("are re-synced to the same rows when the profiles hook runs twice", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    await made(family, parent, grandma);
    await made(family, parent, { ...dentist, participants: [child.member.id] });
    await setBirthday(family, child, { day: 20, month: 1, year: 2015 });
    const before = rowsOf(family);

    for (let run = 0; run < 2; run += 1) {
      family.database.db.transaction((tx) => {
        family.definition().memberProfilesChanged?.({
          tx,
          familyId: family.familyId,
          memberIds: [child.member.id, parent.member.id],
        });
      });
      expect(rowsOf(family)).toEqual(before);
    }
  });

  it("and every event's are given to a member who joins", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const birthday = await made(family, parent, grandma);
    const shared = await made(family, parent, { ...dentist, participants: [child.member.id] });
    await made(family, parent, { ...dentist, title: "Hidden", private: true });
    await setBirthday(family, child, { day: 20, month: 1 });

    const joined = await family.makeSignedInMember({ role: "child", displayName: "Kuba" });

    expect(remindersOf(family, birthday.id)).toContainEqual([joined.member.id, GRANDMA_DEFAULT]);
    expect(remindersOf(family, birthdayItem(child))).toContainEqual([
      joined.member.id,
      "2027-01-20T07:00:00.000Z",
    ]);
    expect(remindersOf(family, shared.id)).toEqual([[child.member.id, DENTIST_DEFAULT]]);
    expect(rowsOf(family).filter((row) => row.memberId === joined.member.id)).toHaveLength(2);

    await setBirthday(family, joined, { day: 25, month: 1 });
    expect(remindersOf(family, birthdayItem(joined))).toHaveLength(4);
  });
});

describe("the module's data handlers", () => {
  it("delete a removed member's settings, own reminders and everyone's reminders of their birthday", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 5 }]);
    await setOwn(family, parent, event.id, [{ minutesBefore: 10 }]);
    await setSettings(family, child, { ...defaults, timed: { minutesBefore: 15 } });
    await setSettings(family, parent, { ...defaults, birthdays: null });
    await setBirthday(family, child, { day: 20, month: 1 });
    await setBirthday(family, admin, { day: 21, month: 1 });

    await noContent(call(family, admin, "DELETE", `/api/v1/members/${child.member.id}`));

    expect(settingRows(family)).toEqual([parent.member.id]);
    expect(ownRows(family)).toEqual([[event.id, parent.member.id, [{ minutesBefore: 10 }]]]);
    expect(rowsOf(family).map((row) => row.memberId)).not.toContain(child.member.id);
    expect(remindersOf(family, birthdayItem(child))).toEqual([]);
    // The parent switched birthdays off: only the admin's own reminder of their birthday is left.
    expect(remindersOf(family, birthdayItem(admin))).toEqual([
      [admin.member.id, "2027-01-21T07:00:00.000Z"],
    ]);
    expect(remindersOf(family, event.id)).toEqual([[parent.member.id, "2027-01-12T16:50:00.000Z"]]);
  });

  it("delete every member's settings and own reminders with the module's data", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });
    await setOwn(family, child, event.id, [{ minutesBefore: 5 }]);
    await setSettings(family, child, { ...defaults, timed: { minutesBefore: 15 } });
    await setSettings(family, parent, { ...defaults, birthdays: null });

    family.database.db.transaction((tx) => {
      family.definition().deleteData({ tx, familyId: family.familyId });
    });

    expect(settingRows(family)).toEqual([]);
    expect(ownRows(family)).toEqual([]);
  });
});

describe("a change that fails", () => {
  it("leaves the event and every reminder as they were when storing a reminder fails", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });
    const before = rowsOf(family);
    family.failing.replace = true;

    expect(
      (
        await call(family, parent, "PATCH", `${eventsUrl}/${event.id}`, {
          changes: { start: "2027-01-13T18:00", end: "2027-01-13T19:00" },
        })
      ).statusCode,
    ).toBe(500);
    expect((await call(family, parent, "POST", eventsUrl, dentist)).statusCode).toBe(500);
    expect(
      (await call(family, child, "PUT", myRemindersUrl(event.id), { choices: [] })).statusCode,
    ).toBe(500);
    expect(
      (
        await call(family, child, "PUT", settingsUrl, {
          ...defaults,
          timed: { minutesBefore: 5 },
        })
      ).statusCode,
    ).toBe(500);

    family.failing.replace = false;
    expect(rowsOf(family)).toEqual(before);
    expect(ownRows(family)).toEqual([]);
    expect(settingRows(family)).toEqual([]);
    expect(
      await answered<CalendarEvent>(call(family, parent, "GET", `${eventsUrl}/${event.id}`)),
    ).toMatchObject({ start: dentist.start });
    expect(
      (
        await answered<{ occurrences: unknown[] }>(
          call(family, parent, "GET", "/api/v1/calendar/occurrences?from=2027-01-01&to=2027-01-31"),
        )
      ).occurrences,
    ).toHaveLength(1);
  });

  it("leaves the birthday and its reminders as they were when storing them fails", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await setBirthday(family, child, { day: 20, month: 1 });
    const before = rowsOf(family);
    family.failing.replace = true;

    expect(
      (
        await call(family, family.admin, "PATCH", `/api/v1/members/${child.member.id}/profile`, {
          birthday: { day: 2, month: 2 },
        })
      ).statusCode,
    ).toBe(500);

    family.failing.replace = false;
    expect(rowsOf(family)).toEqual(before);
  });
});

describe("the reminder settings routes", () => {
  it("answer the defaults until the member saves their own, keeping a row only while they differ", async () => {
    const family = await reminderFamily();
    const { child } = family;

    expect(await answered(call(family, child, "GET", settingsUrl))).toEqual(defaults);

    const own: CalendarReminderSettings = {
      timed: null,
      allDay: { daysBefore: 7, time: "06:15" },
      birthdays: { daysBefore: 2, time: "20:00" },
    };
    expect(await setSettings(family, child, own)).toEqual(own);
    expect(await answered(call(family, child, "GET", settingsUrl))).toEqual(own);
    expect(await answered(call(family, family.parent, "GET", settingsUrl))).toEqual(defaults);
    expect(settingRows(family)).toEqual([child.member.id]);

    expect(await setSettings(family, child, defaults)).toEqual(defaults);
    expect(settingRows(family)).toEqual([]);
  });

  it("refuse a choice that isn't offered", async () => {
    const family = await reminderFamily();
    const { child } = family;

    for (const settings of [
      { ...defaults, timed: { minutesBefore: 45 } },
      { ...defaults, allDay: { daysBefore: 3, time: "18:00" } },
      { ...defaults, birthdays: { daysBefore: 0, time: "24:00" } },
      { ...defaults, allDay: { daysBefore: 1, time: "8:00" } },
      { timed: null, allDay: null },
    ]) {
      await expectValidationFailed(call(family, child, "PUT", settingsUrl, settings));
    }
    expect(settingRows(family)).toEqual([]);
  });

  it("refuse a member whose calendar permission is none", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await setPermission(family, child, "none");

    expect((await call(family, child, "GET", settingsUrl)).statusCode).toBe(403);
    expect((await call(family, child, "PUT", settingsUrl, defaults)).statusCode).toBe(403);
  });
});

describe("the my-reminders routes", () => {
  it("answer where the caller's reminders of an occurrence come from", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });
    const birthday = await made(family, parent, grandma);

    expect(await answered(call(family, child, "GET", myRemindersUrl(event.id)))).toEqual({
      own: null,
      kind: "timed",
      effective: { source: "default", choices: [{ minutesBefore: 60 }] },
    });
    expect(await answered(call(family, admin, "GET", myRemindersUrl(event.id)))).toEqual({
      own: null,
      kind: "timed",
      effective: { source: "none", choices: [] },
    });
    expect(
      await answered(call(family, admin, "GET", myRemindersUrl(birthday.id, "2028-01-15"))),
    ).toEqual({
      own: null,
      kind: "allDay",
      effective: { source: "birthday", choices: [{ daysBefore: 0, time: "08:00" }] },
    });
  });

  it("refuse 4 choices, a choice twice, or one not offered, writing nothing", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, { ...dentist, participants: [child.member.id] });

    for (const choices of [
      [{ minutesBefore: 0 }, { minutesBefore: 5 }, { minutesBefore: 10 }, { minutesBefore: 15 }],
      [{ minutesBefore: 5 }, { minutesBefore: 5 }],
      [{ minutesBefore: 45 }],
      [{ daysBefore: 3, time: "09:00" }],
      [{ daysBefore: 1, time: "09:60" }],
      [{ minutesBefore: 5, daysBefore: 1 }],
    ]) {
      await expectValidationFailed(
        call(family, child, "PUT", myRemindersUrl(event.id), { choices }),
      );
    }
    expect(ownRows(family)).toEqual([]);
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, DENTIST_DEFAULT]]);
  });

  it("answer not-found for another member's private event, and for an event that isn't there", async () => {
    const family = await reminderFamily();
    const { admin, parent } = family;
    const hidden = await made(family, parent, { ...dentist, private: true });

    for (const method of ["GET", "DELETE"] as const) {
      const response = await call(family, admin, method, myRemindersUrl(hidden.id));
      expect(response.statusCode, response.body).toBe(404);
    }
    const put = await call(family, admin, "PUT", myRemindersUrl(hidden.id), { choices: [] });
    expect(put.statusCode, put.body).toBe(404);
    const missing = await call(
      family,
      admin,
      "GET",
      myRemindersUrl("00000000-0000-4000-8000-000000000000"),
    );
    expect(missing.statusCode, missing.body).toBe(404);
    expect(ownRows(family)).toEqual([]);
  });

  it("let a Child with view set their own, and refuse a member whose permission is none", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const event = await made(family, parent, dentist);

    expect((await setOwn(family, child, event.id, [{ minutesBefore: 30 }])).effective).toEqual({
      source: "own",
      choices: [{ minutesBefore: 30 }],
    });
    expect(remindersOf(family, event.id)).toEqual([[child.member.id, "2027-01-12T16:30:00.000Z"]]);

    await setPermission(family, child, "none");
    const response = await call(family, child, "PUT", myRemindersUrl(event.id), { choices: [] });
    expect(response.statusCode, response.body).toBe(403);
    expect(ownRows(family)).toEqual([[event.id, child.member.id, [{ minutesBefore: 30 }]]]);
  });
});
