import {
  problemTypes,
  TASKS_MODULE_KEY,
  type MarkTaskDoneResult,
  type Permission,
  type Task,
  type TaskReminderSetting,
} from "@nothomealone/contracts";
import { asc, eq } from "drizzle-orm";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureModule } from "../../../../../test/fixture-module/index.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import { reminders } from "../../../../platform/database/schema.ts";
import type { ModuleDefinition, ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { tasksModule } from "../../index.ts";
import { taskReminderSettings } from "../sqlite/schema.ts";

/** The fake clock's now: Sunday 2027-01-10, 11:00 in Warsaw, the family's time zone (UTC+1). */
const NOW = "2027-01-10T10:00:00.000Z";
const DUE_DATE = "2027-01-12";
/** 08:00 in Warsaw on the due day, the default time a date-only task reminds at. */
const DATE_REMINDER = "2027-01-12T07:00:00.000Z";
/** 18:00 in Warsaw on the due day, less the default 60 minutes. */
const TIME_REMINDER = "2027-01-12T16:00:00.000Z";

/** What the test can make fail, to see a change's transaction roll back. */
interface Failing {
  /** How many more reminder replacements succeed before one throws; Infinity for all. */
  replacesLeft: number;
  /** Whether another module's time zone hook throws, after tasks re-timed its reminders. */
  zoneHook: boolean;
}

interface ReminderFamily extends Family {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  readonly failing: Failing;
  /** The tasks module as the app built it. */
  definition(): ModuleDefinition;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family in Europe/Warsaw on the clock of {@link NOW}: an admin, a Parent and a Child, none with
 * a zone of their own. Its tasks module stores reminders through a port the test can make throw,
 * and a module after it has a time zone hook that can.
 */
async function reminderFamily(): Promise<ReminderFamily> {
  const failing: Failing = { replacesLeft: Infinity, zoneHook: false };
  let definition: ModuleDefinition | undefined;
  const tasks: ModuleFactory = (platform) => {
    definition = tasksModule({
      ...platform,
      reminders: {
        ...platform.reminders,
        replaceForItem(tx, replacement) {
          if (failing.replacesLeft <= 0) throw new Error("Storing the reminder failed");
          failing.replacesLeft -= 1;
          platform.reminders.replaceForItem(tx, replacement);
        },
      },
    });
    return definition;
  };
  const zoneHook: ModuleDefinition = {
    ...fixtureModule(),
    memberTimeZonesChanged: () => {
      if (failing.zoneHook) throw new Error("Re-timing the fixture's reminders failed");
    },
  };
  const others = instanceModules.filter((module) => module !== tasksModule);
  const family = await makeFamily({ modules: [...others, tasks, zoneHook] });
  families.push(family);
  family.clock.set(NOW);
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent" });
  const child = await family.makeSignedInMember({ role: "child" });
  // The first admin's set-up sets the family's zone to UTC.
  family.database.sqlite.prepare("UPDATE families SET time_zone = ?").run("Europe/Warsaw");
  return {
    ...family,
    admin,
    parent,
    child,
    failing,
    definition: () => {
      if (definition === undefined) throw new Error("The tasks module was not built");
      return definition;
    },
  };
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const settingUrl = "/api/v1/tasks/reminder-setting";

const calls = {
  getSetting: (): Call => ({ method: "GET", url: settingUrl }),
  setSetting: (payload: object): Call => ({ method: "PUT", url: settingUrl, payload }),
  create: (payload: object): Call => ({ method: "POST", url: "/api/v1/tasks", payload }),
  change: (taskId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/tasks/${taskId}`,
    payload,
  }),
  delete: (taskId: string, scope?: "this" | "series"): Call => ({
    method: "DELETE",
    url: `/api/v1/tasks/${taskId}${scope === undefined ? "" : `?scope=${scope}`}`,
  }),
  share: (taskId: string): Call => ({ method: "PUT", url: `/api/v1/tasks/${taskId}/shared` }),
  done: (taskId: string): Call => ({ method: "PUT", url: `/api/v1/tasks/${taskId}/done` }),
  undo: (taskId: string): Call => ({ method: "DELETE", url: `/api/v1/tasks/${taskId}/done` }),
  approve: (taskId: string): Call => ({ method: "POST", url: `/api/v1/tasks/${taskId}/approve` }),
  sendBack: (taskId: string): Call => ({
    method: "POST",
    url: `/api/v1/tasks/${taskId}/send-back`,
    payload: { reason: "Not yet" },
  }),
  profile: (payload: object): Call => ({
    method: "PATCH",
    url: "/api/v1/account/profile",
    payload,
  }),
  familySettings: (payload: object): Call => ({
    method: "PUT",
    url: "/api/v1/settings/family",
    payload,
  }),
};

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

async function noContent(response: Promise<InjectResponse>): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(204);
}

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object = {},
): Promise<Task> {
  return answered<Task>(call(family, member, calls.create({ title: "Bins", ...payload })), 201);
}

/** A task the Parent gives the member, due on {@link DUE_DATE} unless the payload says otherwise. */
async function givenTo(
  family: ReminderFamily,
  member: SignedInTestMember,
  payload: object = {},
): Promise<Task> {
  return made(family, family.parent, {
    assigneeId: member.member.id,
    dueDate: DUE_DATE,
    ...payload,
  });
}

async function setPermission(
  family: ReminderFamily,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  await answered(
    call(family, family.admin, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [TASKS_MODULE_KEY]: permission } },
    }),
  );
}

interface ReminderRow {
  readonly itemId: string;
  readonly memberId: string;
  readonly type: string;
  readonly moment: string;
  readonly params: unknown;
  readonly link: string | null;
}

/** Every stored reminder of tasks, earliest first. */
function rowsOf(family: Family): ReminderRow[] {
  return family.database.db
    .select()
    .from(reminders)
    .where(eq(reminders.moduleKey, TASKS_MODULE_KEY))
    .orderBy(asc(reminders.moment), asc(reminders.memberId))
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

/** The stored reminders of one task, as [member, moment] pairs. */
function remindersOf(family: Family, taskId: string): [string, string][] {
  return rowsOf(family)
    .filter((row) => row.itemId === taskId)
    .map((row) => [row.memberId, row.moment]);
}

function settingRows(family: Family): { memberId: string }[] {
  return family.database.db
    .select({ memberId: taskReminderSettings.memberId })
    .from(taskReminderSettings)
    .all();
}

describe("the reminder setting routes", () => {
  it("answers the defaults until the member saves their own, and saves it", async () => {
    const family = await reminderFamily();
    const { child, parent } = family;

    expect(await answered(call(family, child, calls.getSetting()))).toEqual({
      dayTime: "08:00",
      minutesBefore: 60,
    });
    const saved = { dayTime: "07:30", minutesBefore: 15 } satisfies TaskReminderSetting;
    expect(await answered(call(family, child, calls.setSetting(saved)))).toEqual(saved);
    expect(await answered(call(family, child, calls.getSetting()))).toEqual(saved);
    // Each member has their own.
    expect(await answered(call(family, parent, calls.getSetting()))).toEqual({
      dayTime: "08:00",
      minutesBefore: 60,
    });
  });

  it("keeps a row only while the setting differs from the defaults", async () => {
    const family = await reminderFamily();
    const { child } = family;

    await answered(call(family, child, calls.setSetting({ dayTime: "09:00", minutesBefore: 60 })));
    expect(settingRows(family)).toEqual([{ memberId: child.member.id }]);

    await answered(call(family, child, calls.setSetting({ dayTime: "08:00", minutesBefore: 60 })));
    expect(settingRows(family)).toEqual([]);
    expect(await answered(call(family, child, calls.getSetting()))).toEqual({
      dayTime: "08:00",
      minutesBefore: 60,
    });
  });

  it.each([
    { dayTime: "25:00", minutesBefore: 60 },
    { dayTime: "8:00", minutesBefore: 60 },
    { dayTime: "08:60", minutesBefore: 60 },
    { dayTime: "08:00", minutesBefore: 7 },
    { dayTime: "08:00", minutesBefore: -60 },
    { dayTime: "08:00" },
    { dayTime: "08:00", minutesBefore: 60, extra: true },
  ])("refuses %j and keeps the setting", async (payload) => {
    const family = await reminderFamily();
    const { child } = family;
    const saved = { dayTime: "07:30", minutesBefore: 15 };
    await answered(call(family, child, calls.setSetting(saved)));

    const response = await call(family, child, calls.setSetting(payload));

    expect(response.statusCode, response.body).toBe(400);
    expect(response.json<{ type: string }>().type).toBe(problemTypes.validationFailed);
    expect(await answered(call(family, child, calls.getSetting()))).toEqual(saved);
  });

  it("accepts every minutes-before choice", async () => {
    const family = await reminderFamily();
    for (const minutesBefore of [0, 5, 10, 15, 30, 60, 120, 180, 1440]) {
      const setting = { dayTime: "23:59", minutesBefore };
      expect(await answered(call(family, family.child, calls.setSetting(setting)))).toEqual(
        setting,
      );
    }
  });

  it("refuses a member whose tasks permission is none", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await setPermission(family, child, "none");

    expect((await call(family, child, calls.getSetting())).statusCode).toBe(403);
    expect(
      (await call(family, child, calls.setSetting({ dayTime: "07:00", minutesBefore: 60 })))
        .statusCode,
    ).toBe(403);
    expect(settingRows(family)).toEqual([]);
  });
});

describe("a task's reminder", () => {
  it("is stored for a date-only task at the setting's time on the due day, in the assignee's zone", async () => {
    const family = await reminderFamily();
    const { child } = family;

    const task = await givenTo(family, child, { title: "Bins" });

    expect(rowsOf(family)).toEqual([
      {
        itemId: task.id,
        memberId: child.member.id,
        type: `${TASKS_MODULE_KEY}.task-reminder`,
        moment: DATE_REMINDER,
        params: { taskTitle: "Bins", context: "date" },
        link: `/tasks/${task.id}`,
      },
    ]);
  });

  it("is stored for a timed task the setting's minutes before its due moment in the family's zone", async () => {
    const family = await reminderFamily();
    const { admin } = family;

    const task = await givenTo(family, admin, { title: "Dentist", dueTime: "18:00" });

    expect(rowsOf(family)).toEqual([
      {
        itemId: task.id,
        memberId: admin.member.id,
        type: `${TASKS_MODULE_KEY}.task-reminder`,
        moment: TIME_REMINDER,
        params: { taskTitle: "Dentist", context: "time", time: "18:00" },
        link: `/tasks/${task.id}`,
      },
    ]);
  });

  it("is stored at 08:00 in the assignee's own zone for a date-only task", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await answered(call(family, child, calls.profile({ timeZone: "UTC" })));

    const dated = await givenTo(family, child);
    const timed = await givenTo(family, child, { dueTime: "18:00" });

    expect(remindersOf(family, dated.id)).toEqual([[child.member.id, "2027-01-12T08:00:00.000Z"]]);
    // A due time is read on the family's clock whatever the member's zone.
    expect(remindersOf(family, timed.id)).toEqual([[child.member.id, TIME_REMINDER]]);
  });

  it("isn't stored for an anyone task, one with no due date, or a moment not after now", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;

    await made(family, parent, { dueDate: DUE_DATE });
    await made(family, parent, { dueDate: DUE_DATE, dueTime: "18:00" });
    await made(family, parent, { assigneeId: child.member.id });
    // 08:00 today in Warsaw has passed.
    await givenTo(family, child, { dueDate: "2027-01-10" });
    // 12:00 in Warsaw is 11:00 UTC; an hour before is now, not after it.
    await givenTo(family, child, { dueDate: "2027-01-10", dueTime: "12:00" });
    // Overdue.
    await givenTo(family, child, { dueDate: "2027-01-01" });
    expect(rowsOf(family)).toEqual([]);

    const soon = await givenTo(family, child, { dueDate: "2027-01-10", dueTime: "12:01" });
    expect(remindersOf(family, soon.id)).toEqual([[child.member.id, "2027-01-10T10:01:00.000Z"]]);
  });

  it("is replaced when the task's due date or title changes, and goes with its due date", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const task = await givenTo(family, child);

    await answered(
      call(family, parent, calls.change(task.id, { title: "Recycling", dueDate: "2027-01-13" })),
    );
    expect(rowsOf(family)).toEqual([
      expect.objectContaining({
        itemId: task.id,
        memberId: child.member.id,
        moment: "2027-01-13T07:00:00.000Z",
        params: { taskTitle: "Recycling", context: "date" },
      }),
    ]);

    await answered(call(family, parent, calls.change(task.id, { dueTime: "09:30" })));
    expect(rowsOf(family)).toEqual([
      expect.objectContaining({
        moment: "2027-01-13T07:30:00.000Z",
        params: { taskTitle: "Recycling", context: "time", time: "09:30" },
      }),
    ]);

    await answered(call(family, parent, calls.change(task.id, { dueDate: null })));
    expect(rowsOf(family)).toEqual([]);
  });

  it("moves to the member the task is given to, and goes when it is given to anyone", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const task = await givenTo(family, child);

    await answered(call(family, parent, calls.change(task.id, { assigneeId: parent.member.id })));
    expect(remindersOf(family, task.id)).toEqual([[parent.member.id, DATE_REMINDER]]);

    await answered(call(family, parent, calls.change(task.id, { assigneeId: null })));
    expect(rowsOf(family)).toEqual([]);
  });

  it("stays the owner's when their private task is shared", async () => {
    const family = await reminderFamily();
    const { parent } = family;
    const task = await made(family, parent, { private: true, dueDate: DUE_DATE });
    expect(remindersOf(family, task.id)).toEqual([[parent.member.id, DATE_REMINDER]]);
    const before = family.database.db.select({ id: reminders.id }).from(reminders).all();

    await answered(call(family, parent, calls.share(task.id)));

    expect(remindersOf(family, task.id)).toEqual([[parent.member.id, DATE_REMINDER]]);
    // Replaced, not left as it was.
    expect(family.database.db.select({ id: reminders.id }).from(reminders).all()).not.toEqual(
      before,
    );
  });

  it("goes when the task is done, and comes back when that is undone", async () => {
    const family = await reminderFamily();
    const { child } = family;
    const task = await givenTo(family, child);

    await answered(call(family, child, calls.done(task.id)));
    expect(rowsOf(family)).toEqual([]);

    await answered(call(family, child, calls.undo(task.id)));
    expect(remindersOf(family, task.id)).toEqual([[child.member.id, DATE_REMINDER]]);
  });

  it("goes while the task waits for approval, stays gone once approved, and comes back when sent back", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const approved = await givenTo(family, child, { points: 5 });
    const sentBack = await givenTo(family, child, { points: 5, dueTime: "18:00" });
    expect(rowsOf(family)).toHaveLength(2);

    const waiting = await answered<MarkTaskDoneResult>(
      call(family, child, calls.done(approved.id)),
    );
    expect(waiting.status).toBe("waiting-for-approval");
    await answered(call(family, child, calls.done(sentBack.id)));
    expect(rowsOf(family)).toEqual([]);

    await answered(call(family, parent, calls.approve(approved.id)));
    await answered(call(family, parent, calls.sendBack(sentBack.id)));
    expect(rowsOf(family).map((row) => [row.itemId, row.moment])).toEqual([
      [sentBack.id, TIME_REMINDER],
    ]);
  });

  it("goes when the task is deleted", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const task = await givenTo(family, child);
    const other = await givenTo(family, child, { dueTime: "18:00" });

    await noContent(call(family, parent, calls.delete(task.id)));

    expect(rowsOf(family).map((row) => row.itemId)).toEqual([other.id]);
  });

  it("goes when the task's whole series is deleted", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const task = await givenTo(family, child, {
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });
    const { nextTaskId } = await answered<MarkTaskDoneResult>(
      call(family, child, calls.done(task.id)),
    );
    if (nextTaskId === null) throw new Error("Marking the task done made no next copy");
    expect(remindersOf(family, nextTaskId)).toHaveLength(1);

    await noContent(call(family, parent, calls.delete(nextTaskId, "series")));

    expect(rowsOf(family)).toEqual([]);
  });

  it("is stored for a recurring task's next copy, and goes when undoing removes the copy", async () => {
    const family = await reminderFamily();
    const { child } = family;
    const task = await givenTo(family, child, {
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });

    const { nextTaskId } = await answered<MarkTaskDoneResult>(
      call(family, child, calls.done(task.id)),
    );
    if (nextTaskId === null) throw new Error("Marking the task done made no next copy");
    expect(rowsOf(family).map((row) => [row.itemId, row.memberId, row.moment])).toEqual([
      [nextTaskId, child.member.id, "2027-01-13T07:00:00.000Z"],
    ]);

    await answered(call(family, child, calls.undo(task.id)));

    expect(rowsOf(family).map((row) => [row.itemId, row.moment])).toEqual([
      [task.id, DATE_REMINDER],
    ]);
  });
});

describe("re-timing a member's reminders", () => {
  it("re-times every open dated task given to the member when they save their setting, only theirs", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const dated = await givenTo(family, child);
    const timed = await givenTo(family, child, { dueTime: "18:00" });
    const done = await givenTo(family, child, { dueDate: "2027-01-11" });
    await answered(call(family, child, calls.done(done.id)));
    await givenTo(family, child, { dueDate: null });
    const parents = await givenTo(family, parent);

    await answered(call(family, child, calls.setSetting({ dayTime: "07:30", minutesBefore: 15 })));

    expect(rowsOf(family).map((row) => [row.itemId, row.memberId, row.moment])).toEqual([
      [dated.id, child.member.id, "2027-01-12T06:30:00.000Z"],
      [parents.id, parent.member.id, DATE_REMINDER],
      [timed.id, child.member.id, "2027-01-12T16:45:00.000Z"],
    ]);

    // A task made after uses the saved setting too.
    const later = await givenTo(family, child, { dueDate: "2027-01-14" });
    expect(remindersOf(family, later.id)).toEqual([[child.member.id, "2027-01-14T06:30:00.000Z"]]);
  });

  it("re-times a member's reminders when their own zone changes in their profile", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const dated = await givenTo(family, child);
    const timed = await givenTo(family, child, { dueTime: "18:00" });
    const parents = await givenTo(family, parent);

    await answered(call(family, child, calls.profile({ timeZone: "America/New_York" })));

    // 08:00 in New York (UTC-5); a due time is still read on the family's clock.
    expect(remindersOf(family, dated.id)).toEqual([[child.member.id, "2027-01-12T13:00:00.000Z"]]);
    expect(remindersOf(family, timed.id)).toEqual([[child.member.id, TIME_REMINDER]]);
    expect(remindersOf(family, parents.id)).toEqual([[parent.member.id, DATE_REMINDER]]);

    await answered(call(family, child, calls.profile({ timeZone: null })));
    expect(remindersOf(family, dated.id)).toEqual([[child.member.id, DATE_REMINDER]]);
  });

  it("moves both reminders of a member who follows the family's zone when it changes", async () => {
    const family = await reminderFamily();
    const { admin, child } = family;
    const dated = await givenTo(family, child);
    const timed = await givenTo(family, child, { dueTime: "18:00" });

    await answered(
      call(family, admin, calls.familySettings({ name: "Kowalscy", timeZone: "Asia/Tokyo" })),
    );

    // 08:00 in Tokyo (UTC+9), and 18:00 in Tokyo less an hour.
    expect(remindersOf(family, dated.id)).toEqual([[child.member.id, "2027-01-11T23:00:00.000Z"]]);
    expect(remindersOf(family, timed.id)).toEqual([[child.member.id, "2027-01-12T08:00:00.000Z"]]);
  });

  it("moves only the timed reminder of a member with their own zone when the family's changes", async () => {
    const family = await reminderFamily();
    const { admin, parent } = family;
    await answered(call(family, parent, calls.profile({ timeZone: "Europe/Warsaw" })));
    const dated = await givenTo(family, parent);
    const timed = await givenTo(family, parent, { dueTime: "18:00" });

    await answered(
      call(family, admin, calls.familySettings({ name: "Kowalscy", timeZone: "Asia/Tokyo" })),
    );

    // The day time stays on their own clock; the due time is read on the family's new one.
    expect(remindersOf(family, dated.id)).toEqual([[parent.member.id, DATE_REMINDER]]);
    expect(remindersOf(family, timed.id)).toEqual([[parent.member.id, "2027-01-12T08:00:00.000Z"]]);
  });
});

describe("a change that fails", () => {
  it("leaves the setting and every reminder as they were when re-timing one fails", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await givenTo(family, child);
    await givenTo(family, child, { dueTime: "18:00" });
    const before = rowsOf(family);
    family.failing.replacesLeft = 1;

    const response = await call(
      family,
      child,
      calls.setSetting({ dayTime: "07:30", minutesBefore: 15 }),
    );

    expect(response.statusCode).toBe(500);
    expect(rowsOf(family)).toEqual(before);
    expect(settingRows(family)).toEqual([]);
    family.failing.replacesLeft = Infinity;
    expect(await answered(call(family, child, calls.getSetting()))).toEqual({
      dayTime: "08:00",
      minutesBefore: 60,
    });
  });

  it("leaves the task and its reminder as they were when storing the reminder fails", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    const task = await givenTo(family, child);
    const before = rowsOf(family);
    family.failing.replacesLeft = 0;

    expect(
      (await call(family, parent, calls.change(task.id, { dueDate: "2027-01-20" }))).statusCode,
    ).toBe(500);
    expect(
      (
        await call(
          family,
          parent,
          calls.create({ title: "x", dueDate: DUE_DATE, assigneeId: child.member.id }),
        )
      ).statusCode,
    ).toBe(500);

    family.failing.replacesLeft = Infinity;
    expect(rowsOf(family)).toEqual(before);
    expect(
      await answered<Task>(
        call(family, parent, { method: "GET", url: `/api/v1/tasks/${task.id}` }),
      ),
    ).toMatchObject({ dueDate: DUE_DATE });
  });

  it("leaves the member's zone and reminders as they were when another module's hook fails", async () => {
    const family = await reminderFamily();
    const { child } = family;
    await givenTo(family, child);
    const before = rowsOf(family);
    family.failing.zoneHook = true;

    expect(
      (await call(family, child, calls.profile({ timeZone: "America/New_York" }))).statusCode,
    ).toBe(500);

    expect(rowsOf(family)).toEqual(before);
    expect(
      await answered(call(family, child, { method: "GET", url: "/api/v1/account/profile" })),
    ).toMatchObject({ timeZone: null });
  });

  it("leaves the family's zone and the reminders as they were when another module's hook fails", async () => {
    const family = await reminderFamily();
    const { admin, child } = family;
    await givenTo(family, child);
    const before = rowsOf(family);
    family.failing.zoneHook = true;

    expect(
      (
        await call(
          family,
          admin,
          calls.familySettings({ name: "Kowalscy", timeZone: "Asia/Tokyo" }),
        )
      ).statusCode,
    ).toBe(500);

    expect(rowsOf(family)).toEqual(before);
    expect(
      await answered(call(family, admin, { method: "GET", url: "/api/v1/settings/family" })),
    ).toMatchObject({ timeZone: "Europe/Warsaw" });
  });
});

describe("the module's data handlers", () => {
  it("delete a removed member's setting, keeping the others'", async () => {
    const family = await reminderFamily();
    const { admin, parent, child } = family;
    await answered(call(family, child, calls.setSetting({ dayTime: "07:00", minutesBefore: 60 })));
    await answered(call(family, parent, calls.setSetting({ dayTime: "06:00", minutesBefore: 60 })));

    await noContent(
      call(family, admin, { method: "DELETE", url: `/api/v1/members/${child.member.id}` }),
    );

    expect(settingRows(family)).toEqual([{ memberId: parent.member.id }]);
  });

  it("delete every member's setting with the module's data", async () => {
    const family = await reminderFamily();
    const { parent, child } = family;
    await answered(call(family, child, calls.setSetting({ dayTime: "07:00", minutesBefore: 60 })));
    await answered(call(family, parent, calls.setSetting({ dayTime: "06:00", minutesBefore: 60 })));

    family.database.db.transaction((tx) => {
      family.definition().deleteData({ tx, familyId: family.familyId });
    });

    expect(settingRows(family)).toEqual([]);
  });
});
