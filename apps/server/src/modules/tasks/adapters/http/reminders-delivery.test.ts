import {
  TASKS_MODULE_KEY,
  type NotificationPage,
  type Permission,
  type Task,
} from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { eq } from "drizzle-orm";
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
const REMINDER_TYPE = `${TASKS_MODULE_KEY}.task-reminder`;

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
 * in a family in Europe/Warsaw on the clock of {@link NOW}.
 */
async function deliveryFamily(): Promise<DeliveryFamily> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const family = await makeFamily();
  families.push(family);
  family.clock.set(NOW);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent" });
  const child = await family.makeSignedInMember({ role: "child" });
  family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Europe/Warsaw");
  return { ...family, admin, parent, child };
}

async function call(
  family: Family,
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT",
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

/** A task the Parent gives the Child, due today at 12:30 in Warsaw: reminded at 11:30, in 30 minutes. */
async function dueSoon(family: DeliveryFamily): Promise<Task> {
  return answered<Task>(
    call(family, family.parent, "POST", "/api/v1/tasks", {
      title: "Bins",
      assigneeId: family.child.member.id,
      dueDate: "2027-01-10",
      dueTime: "12:30",
    }),
    201,
  );
}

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
      permissions: { [TASKS_MODULE_KEY]: permission },
    }),
  );
}

/** Every task reminder notification stored, whoever's, as [member, item]. */
function reminderNotifications(family: Family): [string, string | null][] {
  return family.database.db
    .select({ memberId: notifications.memberId, itemId: notifications.itemId })
    .from(notifications)
    .where(eq(notifications.type, REMINDER_TYPE))
    .all()
    .map((row) => [row.memberId, row.itemId]);
}

function storedReminders(family: Family): number {
  return family.database.db.select().from(reminders).all().length;
}

describe("delivering a task's reminder", () => {
  it("tells the assignee once its moment comes, and not before", async () => {
    const family = await deliveryFamily();
    const { child } = family;
    const task = await dueSoon(family);

    await advance(family, 29);
    expect(reminderNotifications(family)).toEqual([]);

    await advance(family, 2);

    const page = await answered<NotificationPage>(
      call(family, child, "GET", "/api/v1/notifications"),
    );
    expect(page.notifications.filter((each) => each.type === REMINDER_TYPE)).toEqual([
      expect.objectContaining({
        type: REMINDER_TYPE,
        moduleKey: TASKS_MODULE_KEY,
        itemId: task.id,
        titleKey: "notifications.taskReminder.title",
        bodyKey: "notifications.taskReminder.body",
        params: { taskTitle: "Bins", context: "time", time: "12:30" },
        link: `/tasks/${task.id}`,
      }),
    ]);
    expect(reminderNotifications(family)).toEqual([[child.member.id, task.id]]);
    expect(storedReminders(family)).toBe(0);
  });

  it("tells no one while tasks is switched off", async () => {
    const family = await deliveryFamily();
    await dueSoon(family);
    await answered(
      call(family, family.admin, "PUT", `/api/v1/modules/${TASKS_MODULE_KEY}/switch`, {
        on: false,
      }),
    );

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([]);
    expect(storedReminders(family)).toBe(0);
  });

  it("doesn't tell an assignee whose tasks permission is none", async () => {
    const family = await deliveryFamily();
    await dueSoon(family);
    await setPermission(family, family.child, "none");

    await advance(family, 31);

    expect(reminderNotifications(family)).toEqual([]);
    expect(storedReminders(family)).toBe(0);
  });
});

describe("a task reminder's text", () => {
  const renderer = new NotificationTextRenderer("en");
  const reminderText = (params: NotificationParams, language: Language) =>
    renderer.render(
      {
        namespace: TASKS_MODULE_KEY,
        titleKey: "notifications.taskReminder.title",
        bodyKey: "notifications.taskReminder.body",
        params,
      },
      language,
    );

  it("says the day for a task with only a date and the time for a timed one, in English", () => {
    expect(reminderText({ taskTitle: "Bins", context: "date" }, "en")).toEqual({
      title: "Task reminder",
      body: 'Task "Bins" is due today',
    });
    expect(reminderText({ taskTitle: "Bins", context: "time", time: "12:30" }, "en")).toEqual({
      title: "Task reminder",
      body: 'Task "Bins" is due at 12:30',
    });
  });

  it("says the same in Polish", () => {
    expect(reminderText({ taskTitle: "Śmieci", context: "date" }, "pl").body).toBe(
      "Zadanie „Śmieci” ma termin dzisiaj",
    );
    expect(reminderText({ taskTitle: "Śmieci", context: "time", time: "12:30" }, "pl").body).toBe(
      "Zadanie „Śmieci” ma termin o 12:30",
    );
  });
});
