import { randomUUID } from "node:crypto";
import {
  COMPLETED_PAGE_SIZE,
  pointsChangedEvent,
  POINTS_HISTORY_PAGE_SIZE,
  problemMediaType,
  problemTypes,
  TASKS_MODULE_KEY,
  taskChangedEvent,
  taskCreatedEvent,
  taskDeletedEvent,
  taskDoneEvent,
  taskShownEvent,
  taskStatusChangedEvent,
  taskUndoneEvent,
  type MarkTaskDoneResult,
  type NotificationPage,
  type Permission,
  type PointsEntry,
  type PointsHistoryPage,
  type PointsTotal,
  type PointsTotals,
  type ProblemType,
  type Task,
  type TaskAssignee,
  type TaskPage,
  type TaskRepeat,
  type UndoTaskDoneResult,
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
import { tasksModule } from "../../index.ts";

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface TasksFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family whose tasks module records what it publishes: the module is built with the platform's
 * port wrapped in a spy that keeps each event and passes it on.
 */
async function tasksFamily(): Promise<TasksFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    tasksModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const others = instanceModules.filter((module) => module !== tasksModule);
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

const calls = {
  list: (view: "mine" | "all" | "completed", cursor?: string): Call => ({
    method: "GET",
    url: `/api/v1/tasks?view=${view}${cursor === undefined ? "" : `&cursor=${cursor}`}`,
  }),
  create: (payload: object): Call => ({ method: "POST", url: "/api/v1/tasks", payload }),
  assignees: (): Call => ({ method: "GET", url: "/api/v1/tasks/assignees" }),
  get: (taskId: string): Call => ({ method: "GET", url: `/api/v1/tasks/${taskId}` }),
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
  tick: (taskId: string, stepId: string): Call => ({
    method: "PUT",
    url: `/api/v1/tasks/${taskId}/checklist/${stepId}/ticked`,
  }),
  untick: (taskId: string, stepId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/tasks/${taskId}/checklist/${stepId}/ticked`,
  }),
  approve: (taskId: string): Call => ({ method: "POST", url: `/api/v1/tasks/${taskId}/approve` }),
  sendBack: (taskId: string, reason: string): Call => ({
    method: "POST",
    url: `/api/v1/tasks/${taskId}/send-back`,
    payload: { reason },
  }),
  totals: (): Call => ({ method: "GET", url: "/api/v1/tasks/points" }),
  history: (memberId: string, cursor?: string): Call => ({
    method: "GET",
    url: `/api/v1/tasks/points/${memberId}/history${cursor === undefined ? "" : `?cursor=${cursor}`}`,
  }),
  adjust: (memberId: string, payload: object): Call => ({
    method: "POST",
    url: `/api/v1/tasks/points/${memberId}/adjustments`,
    payload,
  }),
};

/** Every route on one task and step but the two lists and making a task. */
function everyTaskRoute(taskId: string, stepId: string): { name: string; call: Call }[] {
  return [
    { name: "getTask", call: calls.get(taskId) },
    { name: "changeTask", call: calls.change(taskId, { title: "Changed" }) },
    { name: "deleteTask", call: calls.delete(taskId) },
    { name: "shareTask", call: calls.share(taskId) },
    { name: "markTaskDone", call: calls.done(taskId) },
    { name: "undoTaskDone", call: calls.undo(taskId) },
    { name: "tickChecklistStep", call: calls.tick(taskId, stepId) },
    { name: "untickChecklistStep", call: calls.untick(taskId, stepId) },
    { name: "approveTask", call: calls.approve(taskId) },
    { name: "sendBackTask", call: calls.sendBack(taskId, "Again") },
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

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object = {},
): Promise<Task> {
  return answered<Task>(call(family, member, calls.create({ title: "Tidy up", ...payload })), 201);
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  const response = await call(family, admin, {
    method: "PUT",
    url: `/api/v1/members/${member.member.id}/permissions`,
    payload: { permissions: { [TASKS_MODULE_KEY]: permission } },
  });
  expect(response.statusCode, response.body).toBe(200);
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  const response = await call(family, admin, {
    method: "DELETE",
    url: `/api/v1/members/${member.member.id}`,
  });
  expect(response.statusCode, response.body).toBe(204);
}

async function idsIn(
  family: Family,
  member: SignedInTestMember,
  view: "mine" | "all" | "completed",
): Promise<string[]> {
  const page = await answered<TaskPage>(call(family, member, calls.list(view)));
  return page.tasks.map((task) => task.id);
}

async function notificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = await answered<NotificationPage>(
    call(family, member, { method: "GET", url: "/api/v1/notifications" }),
  );
  return page.notifications.filter((each) => each.moduleKey === TASKS_MODULE_KEY);
}

/** The id of the task's first checklist step. */
function stepOf(task: Task): string {
  return task.checklist[0]?.id ?? "";
}

describe("the tasks routes", () => {
  it("makes a task with its defaults, and reads it", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    const task = await made(family, parent, {
      title: "  Tidy up ",
      checklist: [{ text: " Toys " }],
    });
    expect(task).toEqual({
      id: expect.any(String),
      title: "Tidy up",
      description: "",
      category: "other",
      priority: "medium",
      assigneeId: null,
      private: false,
      ownerId: parent.member.id,
      dueDate: null,
      dueTime: null,
      points: 0,
      status: "open",
      doneBy: null,
      doneAt: null,
      pointsMemberId: null,
      approvedBy: null,
      approvedAt: null,
      sentBack: null,
      createdAt: family.clock.now().toISOString(),
      checklist: [{ id: expect.any(String), text: "Toys", ticked: false }],
      repeat: null,
      seriesId: null,
    });
    expect(await answered<Task>(call(family, parent, calls.get(task.id)))).toEqual(task);
  });

  it("sets a task's points, 0 to 100, on making it and on a change", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent, { points: 10 });
    expect(task.points).toBe(10);
    expect(
      await answered<Task>(call(family, parent, calls.change(task.id, { points: 100 }))),
    ).toMatchObject({ points: 100 });
    for (const points of [101, -1, 1.5]) {
      expectProblem(
        await call(family, parent, calls.create({ title: "Tidy up", points })),
        400,
        problemTypes.validationFailed,
      );
      expectProblem(
        await call(family, parent, calls.change(task.id, { points })),
        400,
        problemTypes.validationFailed,
      );
    }
  });

  it("changes a task's fields and checklist, kept steps keeping their tick", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent, {
      dueDate: "2026-03-02",
      dueTime: "18:00",
      checklist: [{ text: "Toys" }, { text: "Books" }],
    });
    const [toys] = task.checklist;
    if (toys === undefined) throw new Error("The task has no steps");
    await answered(call(family, parent, calls.tick(task.id, toys.id)));

    const changed = await answered<Task>(
      call(
        family,
        parent,
        calls.change(task.id, {
          title: "Tidy the room",
          priority: "high",
          category: "cleaning",
          dueDate: null,
          checklist: [{ id: toys.id, text: "Toys away" }, { text: "Bed" }],
        }),
      ),
    );
    expect(changed).toEqual({
      ...task,
      title: "Tidy the room",
      priority: "high",
      category: "cleaning",
      dueDate: null,
      dueTime: null,
      checklist: [
        { id: toys.id, text: "Toys away", ticked: true },
        { id: expect.any(String), text: "Bed", ticked: false },
      ],
    });
    expectProblem(
      await call(
        family,
        parent,
        calls.change(task.id, { checklist: [{ id: randomUUID(), text: "x" }] }),
      ),
      404,
      problemTypes.notFound,
    );
  });

  it("refuses a due time without a due date, on making and on a change", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await call(family, parent, calls.create({ title: "Tidy up", dueTime: "18:00" })),
      422,
      problemTypes.validationFailed,
    );
    const task = await made(family, parent);
    expectProblem(
      await call(family, parent, calls.change(task.id, { dueTime: "18:00" })),
      422,
      problemTypes.validationFailed,
    );
    const dated = await made(family, parent, { dueDate: "2026-03-02", dueTime: "18:00" });
    expectProblem(
      await call(family, parent, calls.change(dated.id, { dueDate: null, dueTime: "19:00" })),
      422,
      problemTypes.validationFailed,
    );
  });

  it("answers an unknown task or step not-found", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    for (const route of everyTaskRoute(randomUUID(), randomUUID())) {
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
    const task = await made(family, parent, { assigneeId: parent.member.id });
    expectProblem(
      await call(family, parent, calls.tick(task.id, randomUUID())),
      404,
      problemTypes.notFound,
    );
  });
});

describe("the views", () => {
  it("list My tasks, All and Completed, open ones by due date, priority and age", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const make = async (payload: object): Promise<Task> => {
      family.clock.advance({ minutes: 1 });
      return made(family, parent, payload);
    };
    const undated = await make({ assigneeId: child.member.id });
    const late = await make({ dueDate: "2026-03-09", assigneeId: child.member.id });
    const soonLow = await make({ dueDate: "2026-03-02", priority: "low" });
    const soonHigh = await make({ dueDate: "2026-03-02", priority: "high" });
    const forParent = await make({ assigneeId: parent.member.id });
    const done = await make({ assigneeId: child.member.id });
    await answered(call(family, child, calls.done(done.id)));

    expect(await idsIn(family, child, "mine")).toEqual([late.id, undated.id]);
    expect(await idsIn(family, child, "all")).toEqual([
      soonHigh.id,
      soonLow.id,
      late.id,
      undated.id,
      forParent.id,
    ]);
    expect(await idsIn(family, child, "completed")).toEqual([done.id]);
    expect(await answered<TaskPage>(call(family, child, calls.list("all")))).toMatchObject({
      nextCursor: null,
    });
  });

  it("pages Completed newest done first, and refuses a made-up cursor", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const done: string[] = [];
    for (let index = 0; index <= COMPLETED_PAGE_SIZE; index += 1) {
      const task = await made(family, parent);
      family.clock.advance({ minutes: 1 });
      await answered(call(family, parent, calls.done(task.id)));
      done.unshift(task.id);
    }

    const first = await answered<TaskPage>(call(family, parent, calls.list("completed")));
    expect(first.tasks.map((task) => task.id)).toEqual(done.slice(0, COMPLETED_PAGE_SIZE));
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await answered<TaskPage>(
      call(family, parent, calls.list("completed", first.nextCursor ?? "")),
    );
    expect(second).toEqual({
      tasks: [expect.objectContaining({ id: done.at(-1) })],
      nextCursor: null,
    });
    expectProblem(
      await call(family, parent, calls.list("completed", "made-up")),
      400,
      problemTypes.badRequest,
    );
  });
});

describe("permissions", () => {
  it("start as edit for a Parent and view for a Child", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    const task = await made(family, parent, { assigneeId: child.member.id });
    expect(await idsIn(family, child, "mine")).toEqual([task.id]);
    expectProblem(
      await call(family, child, calls.create({ title: "Mine" })),
      403,
      problemTypes.modulePermissionTooLow,
    );
    for (const request of [
      calls.change(task.id, { title: "x" }),
      calls.delete(task.id),
      calls.share(task.id),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.modulePermissionTooLow);
    }
  });

  it("let a Child with view do their own task and take an anyone task, and nothing more", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const steps = { checklist: [{ text: "Toys" }] };
    const own = await made(family, parent, { assigneeId: child.member.id, ...steps });
    const anyone = await made(family, parent, steps);
    const others = await made(family, parent, { assigneeId: parent.member.id, ...steps });

    expect(
      await answered<Task>(call(family, child, calls.tick(own.id, stepOf(own)))),
    ).toMatchObject({
      checklist: [{ ticked: true }],
    });
    await answered(call(family, child, calls.untick(own.id, stepOf(own))));
    await answered(call(family, child, calls.done(own.id)));
    await answered(call(family, child, calls.undo(own.id)));
    expect(await answered<Task>(call(family, child, calls.done(anyone.id)))).toMatchObject({
      status: "done",
      doneBy: child.member.id,
    });

    expectProblem(
      await call(family, child, calls.tick(anyone.id, stepOf(anyone))),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, child, calls.tick(others.id, stepOf(others))),
      403,
      problemTypes.forbidden,
    );
    expectProblem(await call(family, child, calls.done(others.id)), 403, problemTypes.forbidden);
  });

  it("let a Child given edit make and change tasks, but delete only their own", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, child, "edit");
    const others = await made(family, parent, {
      assigneeId: parent.member.id,
      checklist: [{ text: "Toys" }],
    });

    const own = await made(family, child);
    await answered(call(family, child, calls.change(others.id, { title: "Changed" })));
    await answered(call(family, child, calls.tick(others.id, others.checklist[0]?.id ?? "")));
    await answered(call(family, child, calls.done(others.id)));
    expectProblem(await call(family, child, calls.delete(others.id)), 403, problemTypes.forbidden);
    expect((await call(family, child, calls.delete(own.id))).statusCode).toBe(204);
  });

  it("let only the one who marked a task done, or a Parent, undo it", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const sibling = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, sibling, "edit");
    const task = await made(family, parent);

    await answered(call(family, child, calls.done(task.id)));
    expectProblem(await call(family, sibling, calls.undo(task.id)), 403, problemTypes.forbidden);
    await answered(call(family, child, calls.undo(task.id)));
    // Undoing an open task is refused: someone undid it first.
    expectProblem(
      await call(family, child, calls.undo(task.id)),
      409,
      problemTypes.taskStateChanged,
    );

    await answered(call(family, child, calls.done(task.id)));
    expect(await answered<Task>(call(family, parent, calls.undo(task.id)))).toMatchObject({
      status: "open",
      doneBy: null,
      doneAt: null,
    });
  });

  it("let the owner, a Parent or an admin delete a task, and refuse anyone else", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const other = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, child, "edit");
    const childs = async (): Promise<Task> => made(family, child);

    for (const member of [child, parent, admin]) {
      const task = await childs();
      expect((await call(family, member, calls.delete(task.id))).statusCode).toBe(204);
      expectProblem(await call(family, member, calls.get(task.id)), 404, problemTypes.notFound);
    }
    const parents = await made(family, parent);
    expectProblem(await call(family, child, calls.delete(parents.id)), 403, problemTypes.forbidden);
    expect((await call(family, other, calls.delete(parents.id))).statusCode).toBe(204);
  });

  it("refuse none on every route", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, child, "none");
    const task = await made(family, admin, { checklist: [{ text: "Toys" }] });

    const routes = [
      ...everyTaskRoute(task.id, task.checklist[0]?.id ?? ""),
      { name: "listTasks", call: calls.list("all") },
      { name: "createTask", call: calls.create({ title: "x" }) },
      { name: "listTaskAssignees", call: calls.assignees() },
      { name: "listPointsTotals", call: calls.totals() },
      { name: "getPointsHistory", call: calls.history(child.member.id) },
      { name: "adjustPoints", call: calls.adjust(child.member.id, { amount: 1, reason: "x" }) },
    ];
    for (const route of routes) {
      expectProblem(
        await call(family, child, route.call),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
  });
});

describe("private tasks", () => {
  it("are seen by their owner alone: every route answers anyone else not-found", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, owner, { private: true, checklist: [{ text: "Toys" }] });
    expect(task).toMatchObject({ private: true, assigneeId: owner.member.id });

    for (const member of [parent, admin]) {
      for (const route of everyTaskRoute(task.id, task.checklist[0]?.id ?? "")) {
        expectProblem(await call(family, member, route.call), 404, problemTypes.notFound);
      }
      for (const view of ["mine", "all", "completed"] as const) {
        expect(await idsIn(family, member, view)).toEqual([]);
      }
    }
    expect(await idsIn(family, owner, "mine")).toEqual([task.id]);
    expect(await idsIn(family, owner, "all")).toEqual([task.id]);
    expect(await answered<Task>(call(family, owner, calls.get(task.id)))).toEqual(task);
  });

  it("stay given to their owner", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "parent" });
    for (const assigneeId of [parent.member.id, null]) {
      expectProblem(
        await call(family, owner, calls.create({ title: "Mine", private: true, assigneeId })),
        422,
        problemTypes.assigneeNotAllowed,
      );
    }
    const task = await made(family, owner, { private: true, assigneeId: owner.member.id });
    for (const assigneeId of [parent.member.id, null]) {
      expectProblem(
        await call(family, owner, calls.change(task.id, { assigneeId })),
        422,
        problemTypes.assigneeNotAllowed,
      );
    }
    await answered(call(family, owner, calls.change(task.id, { assigneeId: owner.member.id })));
  });

  it("are shared by their owner, and then seen by everyone", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, owner, { private: true });

    const shared = await answered<Task>(call(family, owner, calls.share(task.id)));
    expect(shared).toEqual({ ...task, private: false });
    expect(await answered<Task>(call(family, owner, calls.share(task.id)))).toEqual(shared);
    expect(await idsIn(family, parent, "all")).toEqual([task.id]);
    // A shared task stays shared; only its owner shares, so another's answer is forbidden.
    expectProblem(await call(family, parent, calls.share(task.id)), 403, problemTypes.forbidden);
  });
});

describe("giving a task", () => {
  it("gives it to a member who sees tasks, or to anyone", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const task = await made(family, parent, { assigneeId: child.member.id });
    expect(task.assigneeId).toBe(child.member.id);
    expect(
      await answered<Task>(call(family, parent, calls.change(task.id, { assigneeId: null }))),
    ).toMatchObject({ assigneeId: null });
    expect(
      await answered<Task>(
        call(family, parent, calls.change(task.id, { assigneeId: parent.member.id })),
      ),
    ).toMatchObject({ assigneeId: parent.member.id });
  });

  it("refuses a member with none, a removed one and an unknown one", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const none = await family.makeSignedInMember({ role: "child" });
    const removed = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, none, "none");
    await removeMember(family, admin, removed);
    const task = await made(family, admin);

    for (const assigneeId of [none.member.id, removed.member.id, randomUUID()]) {
      expectProblem(
        await call(family, admin, calls.create({ title: "x", assigneeId })),
        422,
        problemTypes.assigneeNotAllowed,
      );
      expectProblem(
        await call(family, admin, calls.change(task.id, { assigneeId })),
        422,
        problemTypes.assigneeNotAllowed,
      );
    }
    expect(await answered<Task>(call(family, admin, calls.get(task.id)))).toEqual(task);
  });

  it("lists the members a task may be given to, by display name, without none or removed ones", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      displayName: "Mum",
    });
    const child = await family.makeSignedInMember({ role: "child", displayName: "Ada" });
    const none = await family.makeSignedInMember({ role: "child", displayName: "Bea" });
    const removed = await family.makeSignedInMember({ role: "child", displayName: "Cid" });
    await setPermission(family, admin, none, "none");
    await removeMember(family, admin, removed);

    const { assignees } = await answered<{ assignees: TaskAssignee[] }>(
      call(family, child, calls.assignees()),
    );
    expect(assignees).toEqual([
      { memberId: child.member.id, displayName: "Ada" },
      { memberId: admin.member.id, displayName: "Mum" },
    ]);
  });
});

describe("notifications", () => {
  it("tell the member a task is given to, opening the task", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
    const child = await family.makeSignedInMember({ role: "child" });

    const task = await made(family, parent, { title: "Feed the cat", assigneeId: child.member.id });

    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: "tasks.task-given",
        itemId: task.id,
        namespace: TASKS_MODULE_KEY,
        titleKey: "notifications.taskGiven.title",
        bodyKey: "notifications.taskGiven.body",
        params: { giverName: "Dad", taskTitle: "Feed the cat" },
        link: `/tasks/${task.id}`,
      }),
    ]);
  });

  it("are not sent for anyone, to oneself, or for a private task", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });

    await made(family, parent);
    await made(family, parent, { assigneeId: parent.member.id });
    await made(family, parent, { private: true });
    const later = await made(family, parent);
    await answered(call(family, parent, calls.change(later.id, { assigneeId: parent.member.id })));

    expect(await notificationsOf(family, parent)).toEqual([]);
    expect(await notificationsOf(family, child)).toEqual([]);
  });

  it("are taken back from the previous member when given again, and from everyone when deleted", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const sibling = await family.makeSignedInMember({ role: "child" });
    const task = await made(family, parent, { assigneeId: child.member.id });
    expect(await notificationsOf(family, child)).toHaveLength(1);

    await answered(call(family, parent, calls.change(task.id, { assigneeId: sibling.member.id })));
    expect(await notificationsOf(family, child)).toEqual([]);
    expect(await notificationsOf(family, sibling)).toEqual([
      expect.objectContaining({ itemId: task.id }),
    ]);

    await answered(call(family, parent, calls.change(task.id, { assigneeId: null })));
    expect(await notificationsOf(family, sibling)).toEqual([]);

    await answered(call(family, parent, calls.change(task.id, { assigneeId: child.member.id })));
    expect(await notificationsOf(family, child)).toHaveLength(1);
    expect((await call(family, parent, calls.delete(task.id))).statusCode).toBe(204);
    expect(await notificationsOf(family, child)).toEqual([]);
  });
});

describe("live events", () => {
  it("publish each change of a shared task to everyone with view, and none for a repeat", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const toModule: PublishOptions = { audience: { kind: "module" } };

    const task = await made(family, parent, { checklist: [{ text: "Toys" }] });
    const stepId = task.checklist[0]?.id ?? "";
    await answered(call(family, parent, calls.change(task.id, { title: "Changed" })));
    await answered(call(family, parent, calls.change(task.id, { title: "Changed" })));
    await answered(call(family, parent, calls.change(task.id, { assigneeId: parent.member.id })));
    await answered(call(family, parent, calls.tick(task.id, stepId)));
    await answered(call(family, parent, calls.tick(task.id, stepId)));
    await answered(call(family, parent, calls.untick(task.id, stepId)));
    await answered(call(family, parent, calls.done(task.id)));
    await answered(call(family, parent, calls.done(task.id)));
    await answered(call(family, parent, calls.undo(task.id)));
    expectProblem(
      await call(family, parent, calls.undo(task.id)),
      409,
      problemTypes.taskStateChanged,
    );
    await answered(call(family, parent, calls.share(task.id)));
    expect((await call(family, parent, calls.delete(task.id))).statusCode).toBe(204);
    // Reads publish nothing.
    await answered(call(family, parent, calls.list("all")));

    const of = (type: string): Published => ({
      event: { type, taskId: task.id },
      options: toModule,
    });
    expect(family.published).toEqual([
      of(taskCreatedEvent.type),
      of(taskChangedEvent.type),
      of(taskChangedEvent.type),
      of(taskChangedEvent.type),
      of(taskChangedEvent.type),
      of(taskDoneEvent.type),
      of(taskUndoneEvent.type),
      of(taskDeletedEvent.type),
    ]);
  });

  it("publish a private task's changes to its owner alone, and its sharing to everyone", async () => {
    const family = await tasksFamily();
    const owner = await family.makeSignedInMember({ role: "parent" });
    const toOwner = { audience: { kind: "members", memberIds: [owner.member.id] } };

    const task = await made(family, owner, { private: true });
    await answered(call(family, owner, calls.done(task.id)));
    await answered(call(family, owner, calls.share(task.id)));
    const hidden = await made(family, owner, { private: true });
    expect((await call(family, owner, calls.delete(hidden.id))).statusCode).toBe(204);

    expect(family.published).toEqual([
      { event: { type: taskCreatedEvent.type, taskId: task.id }, options: toOwner },
      { event: { type: taskDoneEvent.type, taskId: task.id }, options: toOwner },
      {
        event: { type: taskShownEvent.type, taskId: task.id },
        options: { audience: { kind: "module" } },
      },
      { event: { type: taskCreatedEvent.type, taskId: hidden.id }, options: toOwner },
      { event: { type: taskDeletedEvent.type, taskId: hidden.id }, options: toOwner },
    ]);
  });

  it("publish nothing for a change refused", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const task = await made(family, parent, { assigneeId: parent.member.id });
    family.published.splice(0);

    expectProblem(await call(family, child, calls.done(task.id)), 403, problemTypes.forbidden);
    expectProblem(
      await call(family, parent, calls.change(task.id, { assigneeId: randomUUID() })),
      422,
      problemTypes.assigneeNotAllowed,
    );
    expect(family.published).toEqual([]);
  });
});

describe("a removed member", () => {
  it("loses their private tasks and leaves their shared ones, still given to them", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const shared = await made(family, parent, { assigneeId: parent.member.id });
    await answered(call(family, parent, calls.done(shared.id)));
    const givenToThem = await made(family, admin, { assigneeId: parent.member.id });
    const own = await made(family, parent, { private: true, checklist: [{ text: "x" }] });

    await removeMember(family, admin, parent);

    expect(await answered<Task>(call(family, admin, calls.get(shared.id)))).toMatchObject({
      ownerId: parent.member.id,
      assigneeId: parent.member.id,
      doneBy: parent.member.id,
    });
    expect(await answered<Task>(call(family, admin, calls.get(givenToThem.id)))).toEqual(
      givenToThem,
    );
    const { sqlite } = family.database;
    expect(sqlite.prepare("SELECT count(*) AS n FROM tasks WHERE id = ?").get(own.id)).toEqual({
      n: 0,
    });
    expect(
      sqlite
        .prepare("SELECT count(*) AS n FROM task_checklist_steps WHERE task_id = ?")
        .get(own.id),
    ).toEqual({ n: 0 });
  });
});

describe("another family's rows", () => {
  it("are never listed, and answer not-found by id", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const { sqlite } = family.database;
    const otherFamily = randomUUID();
    const otherMember = randomUUID();
    const otherTask = randomUUID();
    const otherStep = randomUUID();
    const at = family.clock.now().getTime();
    sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, 'stranger', 'Stranger', 'parent', 1, ?, 'red')",
      )
      .run(otherMember, otherFamily, at);
    sqlite
      .prepare(
        "INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority, private, status, created_at, updated_at) VALUES (?, ?, ?, 'Theirs', '', 'other', 'medium', 0, 'open', ?, ?)",
      )
      .run(otherTask, otherFamily, otherMember, at, at);
    sqlite
      .prepare(
        "INSERT INTO task_checklist_steps (id, family_id, task_id, position, text, ticked) VALUES (?, ?, ?, 0, 'x', 0)",
      )
      .run(otherStep, otherFamily, otherTask);

    expect(await idsIn(family, parent, "all")).toEqual([]);
    for (const route of everyTaskRoute(otherTask, otherStep)) {
      expectProblem(await call(family, parent, route.call), 404, problemTypes.notFound);
    }
    expect(sqlite.prepare("SELECT title, status FROM tasks WHERE id = ?").get(otherTask)).toEqual({
      title: "Theirs",
      status: "open",
    });
  });
});

async function markedDone(
  family: Family,
  member: SignedInTestMember,
  taskId: string,
): Promise<MarkTaskDoneResult> {
  return answered<MarkTaskDoneResult>(call(family, member, calls.done(taskId)));
}

async function undone(
  family: Family,
  member: SignedInTestMember,
  taskId: string,
): Promise<UndoTaskDoneResult> {
  return answered<UndoTaskDoneResult>(call(family, member, calls.undo(taskId)));
}

/** Marks the task done, and answers the next copy it made, which it must make. */
async function nextCopy(family: Family, member: SignedInTestMember, taskId: string): Promise<Task> {
  const { nextTaskId } = await markedDone(family, member, taskId);
  if (nextTaskId === null) throw new Error("Marking the task done made no next copy");
  return answered<Task>(call(family, member, calls.get(nextTaskId)));
}

describe("recurring tasks", () => {
  // The family's clock starts on Sunday 2026-03-01, 09:00 UTC, the family's time zone.
  const daily: TaskRepeat = { unit: "day", interval: 1, ends: { kind: "never" } };

  it("makes a task repeating by each unit, in a series, and the next copy on its schedule", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const cases: { repeat: TaskRepeat; shown?: TaskRepeat; next: string }[] = [
      { repeat: { unit: "day", interval: 2, ends: { kind: "never" } }, next: "2026-03-03" },
      {
        repeat: { unit: "week", interval: 1, weekdays: [3, 1], ends: { kind: "after", times: 5 } },
        shown: { unit: "week", interval: 1, weekdays: [1, 3], ends: { kind: "after", times: 5 } },
        next: "2026-03-02",
      },
      {
        repeat: {
          unit: "month",
          interval: 1,
          dayOfMonth: 31,
          ends: { kind: "on", date: "2026-12-31" },
        },
        next: "2026-03-31",
      },
      { repeat: { unit: "year", interval: 1, ends: { kind: "never" } }, next: "2027-03-01" },
    ];
    const seriesIds = new Set<string>();
    for (const { repeat, shown, next } of cases) {
      const task = await made(family, parent, { dueDate: "2026-03-01", repeat });
      expect(task).toMatchObject({ repeat: shown ?? repeat, seriesId: expect.any(String) });
      seriesIds.add(task.seriesId ?? "");
      expect(await answered<Task>(call(family, parent, calls.get(task.id)))).toEqual(task);

      const copy = await nextCopy(family, parent, task.id);
      expect(copy).toMatchObject({ dueDate: next, seriesId: task.seriesId, repeat: task.repeat });
    }
    expect(seriesIds.size).toBe(cases.length);
  });

  it("refuses a repeat the rules refuse, and clearing a copy's due date", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const refused = [
      { title: "x", repeat: daily },
      { title: "x", dueDate: "2026-03-01", repeat: { ...daily, interval: 0 } },
      { title: "x", dueDate: "2026-03-01", repeat: { ...daily, interval: 100 } },
      {
        title: "x",
        dueDate: "2026-03-01",
        repeat: { unit: "week", interval: 1, weekdays: [], ends: { kind: "never" } },
      },
      {
        title: "x",
        dueDate: "2026-03-05",
        repeat: { ...daily, ends: { kind: "on", date: "2026-03-04" } },
      },
    ];
    for (const payload of refused) {
      expectProblem(
        await call(family, parent, calls.create(payload)),
        400,
        problemTypes.validationFailed,
      );
    }
    expect(await idsIn(family, parent, "all")).toEqual([]);

    const plain = await made(family, parent);
    expectProblem(
      await call(family, parent, calls.change(plain.id, { repeat: daily })),
      400,
      problemTypes.validationFailed,
    );
    const copy = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });
    expectProblem(
      await call(family, parent, calls.change(copy.id, { dueDate: null })),
      400,
      problemTypes.validationFailed,
    );
    expect(await answered<Task>(call(family, parent, calls.get(copy.id)))).toEqual(copy);
  });

  it("makes one next copy on marking done, with the copy's fields and its steps unticked", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const task = await made(family, parent, {
      title: "Feed the cat",
      description: "Two scoops",
      category: "pet-care",
      priority: "high",
      assigneeId: child.member.id,
      dueDate: "2026-03-01",
      dueTime: "18:00",
      checklist: [{ text: "Food" }, { text: "Water" }],
      repeat: daily,
    });
    await answered(call(family, child, calls.tick(task.id, stepOf(task))));
    family.clock.advance({ minutes: 30 });

    const done = await markedDone(family, child, task.id);
    expect(done).toMatchObject({ id: task.id, status: "done", nextTaskId: expect.any(String) });
    const copy = await answered<Task>(call(family, child, calls.get(done.nextTaskId ?? "")));
    expect(copy).toEqual({
      ...task,
      id: done.nextTaskId,
      dueDate: "2026-03-02",
      createdAt: family.clock.now().toISOString(),
      checklist: [
        { id: expect.any(String), text: "Food", ticked: false },
        { id: expect.any(String), text: "Water", ticked: false },
      ],
    });
    expect(copy.checklist.map((step) => step.id)).not.toContain(stepOf(task));
    expect(await idsIn(family, child, "mine")).toEqual([copy.id]);
    expect(await idsIn(family, child, "completed")).toEqual([task.id]);
    // Marking it done again makes no second copy, and still names the one it made.
    expect(await markedDone(family, child, task.id)).toMatchObject({ nextTaskId: copy.id });
    expect(await idsIn(family, child, "all")).toEqual([copy.id]);
  });

  it("dates the next copy after the later of its due date and today", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const late = await made(family, parent, {
      dueDate: "2026-02-25",
      repeat: { ...daily, interval: 2 },
    });
    const early = await made(family, parent, { dueDate: "2026-03-05", repeat: daily });
    const today = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });

    // 02-25, 02-27 and 03-01 are past or today: the next on the schedule is 03-03.
    expect((await nextCopy(family, parent, late.id)).dueDate).toBe("2026-03-03");
    expect((await nextCopy(family, parent, early.id)).dueDate).toBe("2026-03-06");
    expect((await nextCopy(family, parent, today.id)).dueDate).toBe("2026-03-02");

    family.clock.advance({ days: 3 });
    const later = await made(family, parent, { dueDate: "2026-03-02", repeat: daily });
    expect((await nextCopy(family, parent, later.id)).dueDate).toBe("2026-03-05");
  });

  it("reads today in the family's time zone, not the server's", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const settings = await call(family, admin, {
      method: "PUT",
      url: "/api/v1/settings/family",
      payload: { name: "", timeZone: "Pacific/Auckland" },
    });
    expect(settings.statusCode, settings.body).toBe(200);
    // 12:00 UTC on 1 March is already 01:00 on 2 March in Auckland (UTC+13).
    family.clock.set("2026-03-01T12:00:00.000Z");
    const overdue = await made(family, admin, { dueDate: "2026-02-27", repeat: daily });

    expect((await nextCopy(family, admin, overdue.id)).dueDate).toBe("2026-03-03");
  });

  it("leaves the copy to anyone when its assignee may no longer be given tasks", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const child = await family.makeSignedInMember({ role: "child" });
    const task = await made(family, admin, {
      assigneeId: child.member.id,
      dueDate: "2026-03-01",
      repeat: daily,
    });
    await setPermission(family, admin, child, "none");
    expect((await nextCopy(family, admin, task.id)).assigneeId).toBeNull();
  });

  it("ends after N times, counting the first, and on a date", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const twice = await made(family, parent, {
      dueDate: "2026-03-01",
      repeat: { ...daily, ends: { kind: "after", times: 2 } },
    });
    const second = await nextCopy(family, parent, twice.id);
    expect(await markedDone(family, parent, second.id)).toMatchObject({ nextTaskId: null });

    const until = await made(family, parent, {
      dueDate: "2026-03-01",
      repeat: { ...daily, ends: { kind: "on", date: "2026-03-02" } },
    });
    const last = await nextCopy(family, parent, until.id);
    expect(last.dueDate).toBe("2026-03-02");
    expect(await markedDone(family, parent, last.id)).toMatchObject({ nextTaskId: null });
    expect(await idsIn(family, parent, "all")).toEqual([]);
  });

  it("takes an undone copy's unchanged next copy back, and counts it no more", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent, {
      dueDate: "2026-03-01",
      repeat: { ...daily, ends: { kind: "after", times: 2 } },
    });
    const copy = await nextCopy(family, parent, task.id);
    family.clock.advance({ minutes: 1 });

    const undoneTask = await undone(family, parent, task.id);
    expect(undoneTask).toMatchObject({ id: task.id, status: "open", nextTask: "removed" });
    expectProblem(await call(family, parent, calls.get(copy.id)), 404, problemTypes.notFound);
    expect(await idsIn(family, parent, "all")).toEqual([task.id]);

    // The copy taken back no longer counts towards the two.
    const again = await nextCopy(family, parent, task.id);
    expect(again.id).not.toBe(copy.id);
    expect(await markedDone(family, parent, again.id)).toMatchObject({ nextTaskId: null });
  });

  it("keeps a changed next copy on undo, and makes no third copy while it is open", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const changes: ((copy: Task) => Call)[] = [
      (copy) => calls.change(copy.id, { title: "Changed" }),
      (copy) => calls.tick(copy.id, stepOf(copy)),
    ];
    for (const change of changes) {
      const task = await made(family, parent, {
        dueDate: "2026-03-01",
        checklist: [{ text: "Toys" }],
        repeat: daily,
      });
      const copy = await nextCopy(family, parent, task.id);
      family.clock.advance({ minutes: 1 });
      await answered(call(family, parent, change(copy)));

      expect(await undone(family, parent, task.id)).toMatchObject({
        status: "open",
        nextTask: "kept",
      });
      expect((await idsIn(family, parent, "all")).toSorted()).toEqual(
        [task.id, copy.id].toSorted(),
      );
      expect(await markedDone(family, parent, task.id)).toMatchObject({ nextTaskId: null });
      expect(await idsIn(family, parent, "all")).toEqual([copy.id]);
      expect((await call(family, parent, calls.delete(copy.id, "series"))).statusCode).toBe(204);
    }
  });

  it("answers none for undoing a task that doesn't repeat", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent);
    await markedDone(family, parent, task.id);
    expect(await undone(family, parent, task.id)).toMatchObject({
      status: "open",
      nextTask: "none",
    });
  });

  it("makes the next copy when the open copy alone is deleted, and none for a done one", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });

    expect((await call(family, parent, calls.delete(task.id, "this"))).statusCode).toBe(204);
    const [skipped] = await idsIn(family, parent, "all");
    const next = await answered<Task>(call(family, parent, calls.get(skipped ?? "")));
    expect(next).toMatchObject({ dueDate: "2026-03-02", seriesId: task.seriesId });

    // With no scope, `this` is meant.
    expect((await call(family, parent, calls.delete(next.id))).statusCode).toBe(204);
    const [after] = await idsIn(family, parent, "all");
    expect(await answered<Task>(call(family, parent, calls.get(after ?? "")))).toMatchObject({
      dueDate: "2026-03-03",
    });

    const third = await nextCopy(family, parent, after ?? "");
    expect((await call(family, parent, calls.delete(third.id, "series"))).statusCode).toBe(204);
    expect(await idsIn(family, parent, "completed")).toEqual([after]);
    // A done copy deleted alone makes no copy.
    expect((await call(family, parent, calls.delete(after ?? "", "this"))).statusCode).toBe(204);
    expect(await idsIn(family, parent, "all")).toEqual([]);
  });

  it("deletes the whole series: every open copy and the repeat, done copies staying in Completed", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const first = await made(family, parent, { dueDate: "2026-02-27", repeat: daily });
    const second = await nextCopy(family, parent, first.id);
    const third = await nextCopy(family, parent, second.id);
    family.clock.advance({ minutes: 1 });
    await answered(call(family, parent, calls.change(third.id, { title: "Changed" })));
    expect(await undone(family, parent, second.id)).toMatchObject({ nextTask: "kept" });

    expect((await call(family, parent, calls.delete(second.id, "series"))).statusCode).toBe(204);

    for (const gone of [second.id, third.id]) {
      expectProblem(await call(family, parent, calls.get(gone)), 404, problemTypes.notFound);
    }
    expect(await idsIn(family, parent, "all")).toEqual([]);
    expect(await idsIn(family, parent, "completed")).toEqual([first.id]);
    expect(await answered<Task>(call(family, parent, calls.get(first.id)))).toMatchObject({
      status: "done",
      seriesId: null,
      repeat: null,
    });
    // Undoing the done copy now takes back nothing and repeats no more.
    expect(await undone(family, parent, first.id)).toMatchObject({ nextTask: "none" });
    expect(await markedDone(family, parent, first.id)).toMatchObject({ nextTaskId: null });
  });

  it("let only the owner, a Parent or an admin delete a copy or its series", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "child" });
    const sibling = await family.makeSignedInMember({ role: "child" });
    const viewer = await family.makeSignedInMember({ role: "child" });
    await setPermission(family, admin, owner, "edit");
    await setPermission(family, admin, sibling, "edit");
    const series = async (): Promise<Task> =>
      made(family, owner, { dueDate: "2026-03-01", repeat: daily });

    const task = await series();
    for (const scope of ["this", "series"] as const) {
      expectProblem(
        await call(family, sibling, calls.delete(task.id, scope)),
        403,
        problemTypes.forbidden,
      );
      expectProblem(
        await call(family, viewer, calls.delete(task.id, scope)),
        403,
        problemTypes.modulePermissionTooLow,
      );
    }
    expect(await idsIn(family, owner, "all")).toEqual([task.id]);
    expect((await call(family, owner, calls.delete(task.id, "series"))).statusCode).toBe(204);
    for (const member of [parent, admin]) {
      const theirs = await series();
      expect((await call(family, member, calls.delete(theirs.id, "series"))).statusCode).toBe(204);
      expectProblem(await call(family, member, calls.get(theirs.id)), 404, problemTypes.notFound);
    }
    expect(await idsIn(family, owner, "all")).toEqual([]);
  });

  it("keep a private series its owner's: its copies stay private and hidden from everyone else", async () => {
    const family = await tasksFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const parent = await family.makeSignedInMember({ role: "parent" });
    const owner = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, owner, {
      private: true,
      dueDate: "2026-03-01",
      checklist: [{ text: "Toys" }],
      repeat: daily,
    });

    const copy = await nextCopy(family, owner, task.id);
    expect(copy).toMatchObject({
      private: true,
      ownerId: owner.member.id,
      assigneeId: owner.member.id,
      seriesId: task.seriesId,
    });
    for (const member of [parent, admin]) {
      for (const route of everyTaskRoute(copy.id, stepOf(copy))) {
        expectProblem(await call(family, member, route.call), 404, problemTypes.notFound);
      }
      expectProblem(
        await call(family, member, calls.delete(copy.id, "series")),
        404,
        problemTypes.notFound,
      );
      expect(await idsIn(family, member, "all")).toEqual([]);
    }
    expect(await idsIn(family, owner, "all")).toEqual([copy.id]);
  });

  it("applies a changed repeat from the next copy, and ends the series with no repeat", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const task = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });
    const copy = await nextCopy(family, parent, task.id);
    expect(copy.dueDate).toBe("2026-03-02");

    const fridays: TaskRepeat = {
      unit: "week",
      interval: 1,
      weekdays: [5],
      ends: { kind: "never" },
    };
    const changed = await answered<Task>(
      call(family, parent, calls.change(copy.id, { repeat: fridays })),
    );
    expect(changed).toMatchObject({
      repeat: fridays,
      seriesId: task.seriesId,
      dueDate: "2026-03-02",
    });
    // The same rule again changes nothing.
    family.published.splice(0);
    expect(
      await answered<Task>(call(family, parent, calls.change(copy.id, { repeat: fridays }))),
    ).toEqual(changed);
    expect(family.published).toEqual([]);
    // The done copy shows its series' rule now.
    expect(await answered<Task>(call(family, parent, calls.get(task.id)))).toMatchObject({
      repeat: fridays,
    });

    const friday = await nextCopy(family, parent, copy.id);
    expect(friday).toMatchObject({ dueDate: "2026-03-06", repeat: fridays });

    const ended = await answered<Task>(
      call(family, parent, calls.change(friday.id, { repeat: null })),
    );
    expect(ended).toMatchObject({ repeat: null, seriesId: null, dueDate: "2026-03-06" });
    expect(await markedDone(family, parent, friday.id)).toMatchObject({ nextTaskId: null });
    expect(await idsIn(family, parent, "all")).toEqual([]);
    expect(await answered<Task>(call(family, parent, calls.get(task.id)))).toMatchObject({
      repeat: null,
      seriesId: null,
    });
  });

  it("publish the next copy's created event, and tell its assignee nothing new", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    const toModule: PublishOptions = { audience: { kind: "module" } };
    const task = await made(family, parent, {
      assigneeId: child.member.id,
      dueDate: "2026-03-01",
      repeat: daily,
    });
    const given = await notificationsOf(family, child);
    expect(given).toEqual([expect.objectContaining({ type: "tasks.task-given", itemId: task.id })]);
    family.published.splice(0);

    const copy = await nextCopy(family, child, task.id);

    expect(family.published).toEqual([
      { event: { type: taskDoneEvent.type, taskId: task.id }, options: toModule },
      { event: { type: taskCreatedEvent.type, taskId: copy.id }, options: toModule },
    ]);
    expect(copy.assigneeId).toBe(child.member.id);
    const after = await notificationsOf(family, child);
    expect(after.filter((each) => each.itemId === copy.id)).toEqual([]);
    expect(after).toHaveLength(given.length);

    family.published.splice(0);
    await undone(family, child, task.id);
    expect(family.published).toEqual([
      { event: { type: taskUndoneEvent.type, taskId: task.id }, options: toModule },
      { event: { type: taskDeletedEvent.type, taskId: copy.id }, options: toModule },
    ]);
  });
});

/** A family with a Parent, a second Parent and a Child, the Child's task worth 5 points. */
async function withChildTask(details: object = {}): Promise<{
  family: TasksFamily;
  parent: SignedInTestMember;
  other: SignedInTestMember;
  child: SignedInTestMember;
  task: Task;
}> {
  const family = await tasksFamily();
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
  const other = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Kid" });
  const task = await made(family, parent, {
    title: "Feed the cat",
    assigneeId: child.member.id,
    points: 5,
    ...details,
  });
  return { family, parent, other, child, task };
}

async function totalsOf(family: Family, member: SignedInTestMember): Promise<PointsTotal[]> {
  return (await answered<PointsTotals>(call(family, member, calls.totals()))).totals;
}

async function totalOf(
  family: Family,
  parent: SignedInTestMember,
  member: SignedInTestMember,
): Promise<number> {
  const totals = await totalsOf(family, parent);
  return totals.find((each) => each.memberId === member.member.id)?.points ?? 0;
}

describe("approval and points", () => {
  it("makes a Child's task with points wait, and adds the points once a Parent approves it", async () => {
    const { family, parent, child, task } = await withChildTask();

    const waiting = await markedDone(family, child, task.id);
    expect(waiting).toMatchObject({
      status: "waiting-for-approval",
      doneBy: child.member.id,
      pointsMemberId: child.member.id,
      approvedBy: null,
    });
    // Waiting tasks stay in My tasks and All, out of Completed.
    expect(await idsIn(family, child, "mine")).toEqual([task.id]);
    expect(await idsIn(family, parent, "all")).toEqual([task.id]);
    expect(await idsIn(family, parent, "completed")).toEqual([]);
    expect(await totalOf(family, parent, child)).toBe(0);
    // Marking it done again changes nothing.
    expect(await markedDone(family, parent, task.id)).toMatchObject({
      status: "waiting-for-approval",
      doneBy: child.member.id,
    });

    family.clock.advance({ minutes: 5 });
    const approved = await answered<Task>(call(family, parent, calls.approve(task.id)));
    expect(approved).toMatchObject({
      status: "done",
      doneBy: child.member.id,
      approvedBy: parent.member.id,
      approvedAt: family.clock.now().toISOString(),
    });
    expect(await idsIn(family, parent, "completed")).toEqual([task.id]);
    expect(await totalOf(family, parent, child)).toBe(5);
    expect(await totalsOf(family, child)).toEqual([
      { memberId: child.member.id, displayName: "Kid", points: 5 },
    ]);
    const history = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(history).toEqual({
      entries: [
        {
          id: expect.any(String),
          memberId: child.member.id,
          kind: "task-approved",
          amount: 5,
          taskId: task.id,
          taskTitle: "Feed the cat",
          byMemberId: parent.member.id,
          createdAt: family.clock.now().toISOString(),
        },
      ],
      nextCursor: null,
    });
  });

  it("refuses approving or sending back a task that isn't waiting", async () => {
    const { family, parent, other, child, task } = await withChildTask();
    for (const request of [calls.approve(task.id), calls.sendBack(task.id, "Again")]) {
      expectProblem(await call(family, parent, request), 409, problemTypes.taskStateChanged);
    }
    await markedDone(family, child, task.id);
    await answered(call(family, parent, calls.approve(task.id)));
    // Another Parent approving it at the same time finds it done.
    for (const request of [calls.approve(task.id), calls.sendBack(task.id, "Again")]) {
      expectProblem(await call(family, other, request), 409, problemTypes.taskStateChanged);
    }
    expect(await totalOf(family, parent, child)).toBe(5);
  });

  it("sends a waiting task back, open again with the reason, until it is marked done again", async () => {
    const { family, parent, child, task } = await withChildTask();
    await markedDone(family, child, task.id);

    expectProblem(
      await call(family, parent, calls.sendBack(task.id, "   ")),
      400,
      problemTypes.validationFailed,
    );
    const sent = await answered<Task>(
      call(family, parent, calls.sendBack(task.id, " The bowl is empty ")),
    );
    expect(sent).toMatchObject({
      status: "open",
      doneBy: null,
      doneAt: null,
      pointsMemberId: null,
      sentBack: {
        by: parent.member.id,
        at: family.clock.now().toISOString(),
        reason: "The bowl is empty",
      },
    });
    expect(await totalOf(family, parent, child)).toBe(0);
    expect(await markedDone(family, child, task.id)).toMatchObject({
      status: "waiting-for-approval",
      sentBack: null,
    });
  });

  it("are a Parent's: a Child may not approve, send back, set points or change them by hand", async () => {
    const { family, parent, child, task } = await withChildTask();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await setPermission(family, admin, child, "edit");
    await markedDone(family, child, task.id);

    for (const request of [
      calls.approve(task.id),
      calls.sendBack(task.id, "Again"),
      calls.create({ title: "Mine", points: 3 }),
      calls.change(task.id, { points: 6 }),
      calls.adjust(child.member.id, { amount: 10, reason: "Please" }),
      calls.history(parent.member.id),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.forbidden);
    }
    // Points of 0 on a new task, or the value the task has on a change, are no setting.
    expect(await made(family, child, { points: 0 })).toMatchObject({ points: 0 });
    await answered(call(family, child, calls.change(task.id, { points: 5, title: "Feed it" })));
    expect(await totalOf(family, parent, child)).toBe(0);
  });

  it("lock a done task's points, and allow none on a private task", async () => {
    const { family, parent, child, task } = await withChildTask();
    await markedDone(family, child, task.id);
    // A waiting task's points still change.
    expect(
      await answered<Task>(call(family, parent, calls.change(task.id, { points: 7 }))),
    ).toMatchObject({ points: 7 });
    await answered(call(family, parent, calls.approve(task.id)));
    expectProblem(
      await call(family, parent, calls.change(task.id, { points: 8 })),
      409,
      problemTypes.taskStateChanged,
    );
    await answered(call(family, parent, calls.change(task.id, { points: 7 })));
    expect(await totalOf(family, parent, child)).toBe(7);

    expectProblem(
      await call(family, parent, calls.create({ title: "Mine", private: true, points: 5 })),
      422,
      problemTypes.validationFailed,
    );
    const own = await made(family, parent, { private: true });
    expectProblem(
      await call(family, parent, calls.change(own.id, { points: 5 })),
      422,
      problemTypes.validationFailed,
    );
  });

  it("are done at once otherwise: a Parent marking a Child's task done approves it", async () => {
    const { family, parent, child, task } = await withChildTask();

    expect(await markedDone(family, parent, task.id)).toMatchObject({
      status: "done",
      doneBy: parent.member.id,
      pointsMemberId: child.member.id,
      approvedBy: parent.member.id,
    });
    expect(await totalOf(family, parent, child)).toBe(5);

    // A Child's task with 0 points, and a Parent's task a Child marks done, don't wait.
    const none = await made(family, parent, { assigneeId: child.member.id });
    expect(await markedDone(family, child, none.id)).toMatchObject({ status: "done" });
    const parents = await made(family, parent, { assigneeId: parent.member.id, points: 3 });
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await setPermission(family, admin, child, "edit");
    expect(await markedDone(family, child, parents.id)).toMatchObject({
      status: "done",
      pointsMemberId: parent.member.id,
      approvedBy: null,
    });
    expect(await totalOf(family, parent, parent)).toBe(3);
  });

  it("give an anyone task's points to whoever marks it done", async () => {
    const { family, parent, other, child } = await withChildTask();
    const anyone = await made(family, parent, { points: 4 });
    expect(await markedDone(family, child, anyone.id)).toMatchObject({
      status: "waiting-for-approval",
      pointsMemberId: child.member.id,
    });
    await answered(call(family, other, calls.approve(anyone.id)));
    expect(await totalOf(family, parent, child)).toBe(4);

    const another = await made(family, parent, { points: 2 });
    expect(await markedDone(family, other, another.id)).toMatchObject({
      status: "done",
      pointsMemberId: other.member.id,
      approvedBy: null,
    });
    expect(await totalOf(family, parent, other)).toBe(2);
  });

  it("let only a Parent undo a task once its points were added, taking them back", async () => {
    const { family, parent, child, task } = await withChildTask();
    await markedDone(family, child, task.id);
    // While it waits, the Child who marked it done may undo it.
    expect(await undone(family, child, task.id)).toMatchObject({ status: "open" });
    expectProblem(
      await call(family, child, calls.undo(task.id)),
      409,
      problemTypes.taskStateChanged,
    );

    await markedDone(family, child, task.id);
    await answered(call(family, parent, calls.approve(task.id)));
    expectProblem(await call(family, child, calls.undo(task.id)), 403, problemTypes.forbidden);
    family.clock.advance({ minutes: 1 });
    expect(await undone(family, parent, task.id)).toMatchObject({
      status: "open",
      doneBy: null,
      pointsMemberId: null,
      approvedBy: null,
      approvedAt: null,
    });
    expect(await totalOf(family, parent, child)).toBe(0);
    const history = await answered<PointsHistoryPage>(
      call(family, parent, calls.history(child.member.id)),
    );
    expect(history.entries.map((entry) => [entry.kind, entry.amount, entry.byMemberId])).toEqual([
      ["approval-undone", -5, parent.member.id],
      ["task-approved", 5, parent.member.id],
    ]);
  });

  it("make a recurring copy's next copy when it waits, never on approval, and take it back on sending back", async () => {
    const { family, parent, child, task } = await withChildTask({
      dueDate: "2026-03-01",
      repeat: { unit: "day", interval: 1, ends: { kind: "never" } },
    });

    const waiting = await markedDone(family, child, task.id);
    expect(waiting).toMatchObject({
      status: "waiting-for-approval",
      nextTaskId: expect.any(String),
    });
    const next = waiting.nextTaskId ?? "";
    expect(await idsIn(family, child, "mine")).toEqual([task.id, next]);

    family.clock.advance({ minutes: 1 });
    await answered(call(family, parent, calls.sendBack(task.id, "Again")));
    expectProblem(await call(family, parent, calls.get(next)), 404, problemTypes.notFound);
    expect(await idsIn(family, child, "mine")).toEqual([task.id]);

    const again = await markedDone(family, child, task.id);
    await answered(call(family, parent, calls.approve(task.id)));
    // Approval made no copy of its own: the one marking it done made is the only one open.
    expect(await idsIn(family, parent, "all")).toEqual([again.nextTaskId]);
  });

  it("notify every Parent of a waiting task, and its member of approval or sending back", async () => {
    const { family, parent, other, child, task } = await withChildTask();
    const sendBackTask = await made(family, parent, {
      title: "Bins",
      assigneeId: child.member.id,
      points: 1,
    });
    await markedDone(family, child, task.id);
    for (const each of [parent, other]) {
      expect(await notificationsOf(family, each)).toEqual([
        expect.objectContaining({
          type: "tasks.task-waiting-for-approval",
          itemId: task.id,
          titleKey: "notifications.taskWaitingForApproval.title",
          bodyKey: "notifications.taskWaitingForApproval.body",
          params: { memberName: "Kid", taskTitle: "Feed the cat", points: 5, count: 5 },
          link: `/tasks/${task.id}`,
        }),
      ]);
    }
    await answered(call(family, other, calls.approve(task.id)));
    await markedDone(family, child, sendBackTask.id);
    await answered(call(family, parent, calls.sendBack(sendBackTask.id, "Not yet")));

    const childs = await notificationsOf(family, child);
    expect(childs.filter((each) => each.type !== "tasks.task-given")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "tasks.task-sent-back",
          itemId: sendBackTask.id,
          titleKey: "notifications.taskSentBack.title",
          bodyKey: "notifications.taskSentBack.body",
          params: { taskTitle: "Bins", reason: "Not yet" },
          link: `/tasks/${sendBackTask.id}`,
        }),
        expect.objectContaining({
          type: "tasks.task-approved",
          itemId: task.id,
          titleKey: "notifications.taskApproved.title",
          bodyKey: "notifications.taskApproved.body",
          params: { taskTitle: "Feed the cat", points: 5, count: 5 },
          link: `/tasks/${task.id}`,
        }),
      ]),
    );
    expect(childs.filter((each) => each.type !== "tasks.task-given")).toHaveLength(2);
    // Approving and sending back withdraw nothing.
    expect(await notificationsOf(family, parent)).toHaveLength(2);
  });

  it("notify the Child when a Parent marks their task done, and nobody for a private task", async () => {
    const { family, parent, other, child, task } = await withChildTask();
    await markedDone(family, parent, task.id);
    expect(
      (await notificationsOf(family, child)).filter((each) => each.type !== "tasks.task-given"),
    ).toEqual([expect.objectContaining({ type: "tasks.task-approved", itemId: task.id })]);
    // The Parent who marked it done and the other Parent hear nothing: nothing waits.
    expect(await notificationsOf(family, parent)).toEqual([]);
    expect(await notificationsOf(family, other)).toEqual([]);

    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await setPermission(family, admin, child, "edit");
    const own = await made(family, child, { private: true });
    await markedDone(family, child, own.id);
    for (const each of [parent, other, admin]) {
      expect(await notificationsOf(family, each)).toEqual([]);
    }
  });

  it("publish a status change to the task's audience, and points to the member and every Parent", async () => {
    const { family, parent, other, child, task } = await withChildTask();
    await markedDone(family, child, task.id);
    family.published.splice(0);

    await answered(call(family, parent, calls.approve(task.id)));
    await undone(family, parent, task.id);
    await markedDone(family, child, task.id);
    await answered(call(family, parent, calls.sendBack(task.id, "Again")));
    await answered(
      call(family, parent, calls.adjust(child.member.id, { amount: 3, reason: "Extra" })),
      201,
    );

    const toModule: PublishOptions = { audience: { kind: "module" } };
    const points: Published = {
      event: { type: pointsChangedEvent.type, memberId: child.member.id },
      options: {
        audience: {
          kind: "members",
          memberIds: expect.arrayContaining([child.member.id, parent.member.id, other.member.id]),
        },
      },
    };
    expect(family.published).toEqual([
      { event: { type: taskStatusChangedEvent.type, taskId: task.id }, options: toModule },
      points,
      { event: { type: taskUndoneEvent.type, taskId: task.id }, options: toModule },
      points,
      { event: { type: taskDoneEvent.type, taskId: task.id }, options: toModule },
      { event: { type: taskStatusChangedEvent.type, taskId: task.id }, options: toModule },
      points,
    ]);
    // Every Parent once, the founding admin too, and the member.
    const audience = family.published[1]?.options.audience;
    const memberIds = audience?.kind === "members" ? audience.memberIds : [];
    expect(new Set(memberIds).size).toBe(memberIds.length);
    expect(memberIds).toHaveLength(4);
  });

  it("change a member's points by hand, below 0 too, for a member who isn't removed", async () => {
    const { family, parent, child } = await withChildTask();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const gone = await family.makeSignedInMember({ role: "child" });

    const entry = await answered<PointsEntry>(
      call(
        family,
        parent,
        calls.adjust(child.member.id, { amount: -12, reason: "  Broke a cup " }),
      ),
      201,
    );
    expect(entry).toEqual({
      id: expect.any(String),
      memberId: child.member.id,
      kind: "by-hand",
      amount: -12,
      reason: "Broke a cup",
      byMemberId: parent.member.id,
      createdAt: family.clock.now().toISOString(),
    });
    expect(await totalOf(family, parent, child)).toBe(-12);

    for (const payload of [
      { amount: 0, reason: "Nothing" },
      { amount: 1001, reason: "Too much" },
      { amount: 5, reason: " " },
    ]) {
      expectProblem(
        await call(family, parent, calls.adjust(child.member.id, payload)),
        400,
        problemTypes.validationFailed,
      );
    }
    await answered(
      call(family, parent, calls.adjust(gone.member.id, { amount: 2, reason: "Before" })),
      201,
    );
    await removeMember(family, admin, gone);
    for (const memberId of [gone.member.id, randomUUID()]) {
      expectProblem(
        await call(family, parent, calls.adjust(memberId, { amount: 5, reason: "Gone" })),
        404,
        problemTypes.notFound,
      );
    }
    // A removed member's history stays for a Parent, and they leave the totals.
    const kept = await answered<PointsHistoryPage>(
      call(family, parent, calls.history(gone.member.id)),
    );
    expect(kept.entries.map((each) => each.amount)).toEqual([2]);
    expect((await totalsOf(family, parent)).map((each) => each.memberId)).not.toContain(
      gone.member.id,
    );
  });

  it("list every member's total for a Parent by display name, and page a history newest first", async () => {
    const { family, parent, other, child } = await withChildTask();
    const amounts = Array.from({ length: POINTS_HISTORY_PAGE_SIZE + 2 }, (_, index) => index + 1);
    for (const amount of amounts) {
      await answered(
        call(family, parent, calls.adjust(child.member.id, { amount, reason: "Step" })),
        201,
      );
      family.clock.advance({ ms: 1000 });
    }

    const totals = await totalsOf(family, parent);
    expect(totals.map((each) => each.displayName)).toEqual(
      totals.map((each) => each.displayName).toSorted((a, b) => a.localeCompare(b)),
    );
    expect(totals).toEqual(
      expect.arrayContaining([
        { memberId: child.member.id, displayName: "Kid", points: amounts.reduce((a, b) => a + b) },
        { memberId: other.member.id, displayName: "Mum", points: 0 },
      ]),
    );

    const first = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(first.entries.map((each) => each.amount)).toEqual(
      amounts.toReversed().slice(0, POINTS_HISTORY_PAGE_SIZE),
    );
    expect(first.nextCursor).not.toBeNull();
    const second = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id, first.nextCursor ?? "")),
    );
    expect(second).toEqual({
      entries: [expect.objectContaining({ amount: 2 }), expect.objectContaining({ amount: 1 })],
      nextCursor: null,
    });
    expectProblem(
      await call(family, child, calls.history(child.member.id, "made-up")),
      400,
      problemTypes.badRequest,
    );
  });

  it("keep the points given once the done task is deleted, with its title", async () => {
    const { family, parent, child, task } = await withChildTask();
    await markedDone(family, parent, task.id);
    expect((await call(family, parent, calls.delete(task.id))).statusCode).toBe(204);
    expect(await totalOf(family, parent, child)).toBe(5);
    const history = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(history.entries).toHaveLength(1);
    expect(history.entries[0]).toMatchObject({ taskTitle: "Feed the cat", amount: 5 });
    expect(history.entries[0]).not.toHaveProperty("taskId");
  });
});
