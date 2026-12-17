import {
  CALENDAR_MODULE_KEY,
  type CalendarEvent,
  type NotificationPage,
  type Permission,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { asc, eq } from "drizzle-orm";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { notifications, reminders } from "../../../../platform/database/schema.ts";
import type { NotificationParams } from "../../../../platform/notifications/notification-recipients.ts";
import { NotificationTextRenderer } from "../../../../platform/notifications/notification-text.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

/** The fake clock's now: Sunday 2027-01-10, 11:00 in Warsaw, the family's time zone (UTC+1). */
const NOW = "2027-01-10T10:00:00.000Z";
const EVENT_REMINDER = `${CALENDAR_MODULE_KEY}.event-reminder`;
const BIRTHDAY_REMINDER = `${CALENDAR_MODULE_KEY}.birthday-reminder`;

interface DeliveryFamily extends Family {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
  vi.useRealTimers();
});

/**
 * The instance's modules on fake timeouts, so the reminder timer wakes when the test moves time on,
 * in a family in Europe/Warsaw on the clock of `now`.
 */
async function deliveryFamily(now = NOW): Promise<DeliveryFamily> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const family = await makeFamily();
  families.push(family);
  family.clock.set(now);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Ewa" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Europe/Warsaw");
  return { ...family, admin, parent, child };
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

async function made(
  family: DeliveryFamily,
  payload: object,
  by: SignedInTestMember = family.parent,
): Promise<CalendarEvent> {
  return answered<CalendarEvent>(call(family, by, "POST", "/api/v1/calendar/events", payload), 201);
}

/**
 * Lunch today at 12:30 in Warsaw, the child taking part: reminded by default an hour before, at
 * 11:30, in 30 minutes.
 */
const lunch = (child: SignedInTestMember) => ({
  title: "Lunch",
  allDay: false,
  start: "2027-01-10T12:30",
  end: "2027-01-10T13:00",
  participants: [child.member.id],
});

/** Moves the clock and the timeouts on together. */
async function advance(family: Family, minutes: number): Promise<void> {
  family.clock.advance({ minutes });
  await vi.advanceTimersByTimeAsync(minutes * 60 * 1000);
}

async function setPermission(
  family: DeliveryFamily,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, family.admin, "PUT", `/api/v1/members/${member.member.id}/permissions`, {
      permissions: { [CALENDAR_MODULE_KEY]: permission },
    }),
  );
}

/** Every calendar reminder notification stored, whoever's, as [member, type, item]. */
function reminderNotifications(family: Family): [string, string, string | null][] {
  return family.database.db
    .select({
      memberId: notifications.memberId,
      type: notifications.type,
      itemId: notifications.itemId,
    })
    .from(notifications)
    .where(eq(notifications.moduleKey, CALENDAR_MODULE_KEY))
    .all()
    .map((row) => [row.memberId, row.type, row.itemId]);
}

/** Every stored calendar reminder, as [item, member, moment], earliest first. */
function storedReminders(family: Family): [string, string, string][] {
  return family.database.db
    .select()
    .from(reminders)
    .where(eq(reminders.moduleKey, CALENDAR_MODULE_KEY))
    .orderBy(asc(reminders.moment), asc(reminders.memberId))
    .all()
    .map((row) => [row.itemId, row.memberId, row.moment.toISOString()]);
}

async function notificationsOf(family: Family, member: SignedInTestMember) {
  const page = await answered<NotificationPage>(
    call(family, member, "GET", "/api/v1/notifications"),
  );
  return page.notifications.filter((each) => each.moduleKey === CALENDAR_MODULE_KEY);
}

describe("delivering an event's reminder", () => {
  it("tells the participant once its moment comes, and not before, linking to the event", async () => {
    const family = await deliveryFamily();
    const { child } = family;
    const event = await made(family, lunch(child));

    await advance(family, 29);
    expect(reminderNotifications(family)).toEqual([]);

    await advance(family, 2);

    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: EVENT_REMINDER,
        moduleKey: CALENDAR_MODULE_KEY,
        itemId: event.id,
        titleKey: "notifications.eventReminder.title",
        bodyKey: "notifications.eventReminder.body",
        params: { context: "timed", event: "Lunch", date: Date.UTC(2027, 0, 10), time: "12:30" },
        link: `/calendar/events/${event.id}`,
      }),
    ]);
    expect(reminderNotifications(family)).toEqual([[child.member.id, EVENT_REMINDER, event.id]]);
    expect(storedReminders(family)).toEqual([]);
  });

  it("stores the next occurrence's once a repeating event's fires, linking to the occurrence", async () => {
    const family = await deliveryFamily();
    const { child } = family;
    const event = await made(family, {
      ...lunch(child),
      repeat: { unit: "day", interval: 1, ends: { kind: "after", times: 3 } },
    });

    await advance(family, 31);

    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: EVENT_REMINDER,
        itemId: event.id,
        link: `/calendar/events/${event.id}?at=${encodeURIComponent("2027-01-10T12:30")}`,
      }),
    ]);
    expect(storedReminders(family)).toEqual([
      [event.id, child.member.id, "2027-01-11T10:30:00.000Z"],
    ]);

    await advance(family, 24 * 60);
    await advance(family, 24 * 60);

    expect(reminderNotifications(family)).toHaveLength(3);
    expect((await notificationsOf(family, child)).map((each) => each.link)).toContain(
      `/calendar/events/${event.id}?at=${encodeURIComponent("2027-01-12T12:30")}`,
    );
    // The third was the last.
    expect(storedReminders(family)).toEqual([]);
  });

  it("tells every member of a Birthday event, as a birthday", async () => {
    const family = await deliveryFamily("2027-01-15T06:30:00.000Z");
    const { admin, parent, child } = family;
    const event = await made(family, {
      title: "Grandma",
      category: "birthday",
      allDay: true,
      start: "2026-01-15",
      end: "2026-01-15",
      repeat: { unit: "year", interval: 1, ends: { kind: "never" } },
      birthYear: 1950,
    });

    await advance(family, 31);

    for (const member of [admin, parent, child]) {
      expect(await notificationsOf(family, member)).toEqual([
        expect.objectContaining({
          type: BIRTHDAY_REMINDER,
          itemId: event.id,
          titleKey: "notifications.birthdayReminder.title",
          bodyKey: "notifications.birthdayReminder.body",
          params: { context: "event", event: "Grandma", date: Date.UTC(2027, 0, 15) },
          link: `/calendar/events/${event.id}?at=2027-01-15`,
        }),
      ]);
    }
    // Next year's, for each of them.
    expect(storedReminders(family).map(([, , moment]) => moment)).toEqual([
      "2028-01-15T07:00:00.000Z",
      "2028-01-15T07:00:00.000Z",
      "2028-01-15T07:00:00.000Z",
    ]);
  });

  it("tells no one once the event is made private, and its owner still", async () => {
    const family = await deliveryFamily();
    const { admin, parent, child } = family;
    const event = await made(family, {
      ...lunch(child),
      participants: [admin.member.id, parent.member.id, child.member.id],
    });
    // No route makes a shared event private again: the delivery's own check is what is tested.
    family.database.sqlite
      .prepare("UPDATE calendar_events SET private = 1 WHERE id = ?")
      .run(event.id);

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([[parent.member.id, EVENT_REMINDER, event.id]]);
  });

  it("tells no one once the event is deleted", async () => {
    const family = await deliveryFamily();
    const { parent, child } = family;
    const event = await made(family, lunch(child));
    const response = await call(family, parent, "DELETE", `/api/v1/calendar/events/${event.id}`);
    expect(response.statusCode).toBe(204);

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([]);
    expect(storedReminders(family)).toEqual([]);
  });

  it("tells no one while the calendar is switched off", async () => {
    const family = await deliveryFamily();
    await made(family, {
      ...lunch(family.child),
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });
    await answered(
      call(family, family.admin, "PUT", `/api/v1/modules/${CALENDAR_MODULE_KEY}/switch`, {
        on: false,
      }),
    );

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([]);
  });

  it("doesn't tell a participant whose calendar permission is none", async () => {
    const family = await deliveryFamily();
    await made(family, lunch(family.child));
    await setPermission(family, family.child, "none");

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([]);
  });
});

describe("delivering a profile birthday's reminder", () => {
  it("tells every member on the day at 08:00, then stores next year's", async () => {
    const family = await deliveryFamily("2027-01-11T06:30:00.000Z");
    const { admin, parent, child } = family;
    await answered(
      call(family, admin, "PATCH", `/api/v1/members/${child.member.id}/profile`, {
        birthday: { day: 11, month: 1, year: 2015 },
      }),
    );

    await advance(family, 29);
    expect(reminderNotifications(family)).toEqual([]);
    await advance(family, 2);

    for (const member of [admin, parent, child]) {
      expect(await notificationsOf(family, member)).toEqual([
        expect.objectContaining({
          type: BIRTHDAY_REMINDER,
          itemId: `birthday-${child.member.id}`,
          params: {
            context: "birthdayAge",
            name: "Ola",
            date: Date.UTC(2027, 0, 11),
            age: 12,
          },
          link: `/members/${child.member.id}`,
        }),
      ]);
    }
    expect(storedReminders(family).map(([, , moment]) => moment)).toEqual([
      "2028-01-11T07:00:00.000Z",
      "2028-01-11T07:00:00.000Z",
      "2028-01-11T07:00:00.000Z",
    ]);
  });

  it("doesn't tell a member whose calendar permission is none", async () => {
    const family = await deliveryFamily("2027-01-11T06:30:00.000Z");
    const { admin, parent, child } = family;
    await answered(
      call(family, admin, "PATCH", `/api/v1/members/${parent.member.id}/profile`, {
        birthday: { day: 11, month: 1 },
      }),
    );
    await setPermission(family, child, "none");

    await advance(family, 31);

    expect(
      reminderNotifications(family)
        .map(([member]) => member)
        .toSorted(),
    ).toEqual([admin.member.id, parent.member.id].toSorted());
  });
});

describe("a calendar reminder's text", () => {
  const renderer = new NotificationTextRenderer("en");
  const text = (keyName: string, params: NotificationParams, language: Language) =>
    renderer.render(
      {
        namespace: CALENDAR_MODULE_KEY,
        titleKey: `notifications.${keyName}.title`,
        bodyKey: `notifications.${keyName}.body`,
        params,
      },
      language,
    );
  const date = Date.UTC(2027, 0, 12);

  it("says the event, its day and its time, in English", () => {
    expect(
      text("eventReminder", { context: "timed", event: "Dentist", date, time: "18:00" }, "en"),
    ).toEqual({
      title: "Event reminder",
      body: '"Dentist" starts Tuesday, January 12 at 18:00',
    });
    expect(text("eventReminder", { context: "allDay", event: "Trip", date }, "en").body).toBe(
      '"Trip" is on Tuesday, January 12',
    );
    expect(text("birthdayReminder", { context: "event", event: "Grandma", date }, "en")).toEqual({
      title: "Birthday reminder",
      body: '"Grandma" is on Tuesday, January 12',
    });
    expect(text("birthdayReminder", { context: "birthday", name: "Ola", date }, "en").body).toBe(
      "Ola's birthday is on Tuesday, January 12",
    );
    expect(
      text("birthdayReminder", { context: "birthdayAge", name: "Ola", date, age: 12 }, "en").body,
    ).toBe("Ola turns 12 on Tuesday, January 12");
  });

  it("says the same in Polish", () => {
    expect(
      text("eventReminder", { context: "timed", event: "Dentysta", date, time: "18:00" }, "pl"),
    ).toEqual({
      title: "Przypomnienie o wydarzeniu",
      body: "„Dentysta” – wtorek, 12 stycznia, godz. 18:00",
    });
    expect(text("eventReminder", { context: "allDay", event: "Wycieczka", date }, "pl").body).toBe(
      "„Wycieczka” – wtorek, 12 stycznia, cały dzień",
    );
    expect(text("birthdayReminder", { context: "event", event: "Babcia", date }, "pl")).toEqual({
      title: "Przypomnienie o urodzinach",
      body: "„Babcia” – wtorek, 12 stycznia",
    });
    expect(text("birthdayReminder", { context: "birthday", name: "Ola", date }, "pl").body).toBe(
      "Ola obchodzi urodziny – wtorek, 12 stycznia",
    );
    expect(
      text("birthdayReminder", { context: "birthdayAge", name: "Ola", date, age: 12 }, "pl").body,
    ).toBe("Ola obchodzi 12. urodziny – wtorek, 12 stycznia");
  });
});
