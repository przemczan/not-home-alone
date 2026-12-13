import { randomUUID } from "node:crypto";
import {
  COMPLETED_PAGE_SIZE,
  problemMediaType,
  problemTypes,
  TASKS_MODULE_KEY,
  taskChangedEvent,
  taskCreatedEvent,
  taskDeletedEvent,
  taskDoneEvent,
  taskShownEvent,
  taskUndoneEvent,
  type NotificationPage,
  type Permission,
  type ProblemType,
  type Task,
  type TaskAssignee,
  type TaskPage,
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
  delete: (taskId: string): Call => ({ method: "DELETE", url: `/api/v1/tasks/${taskId}` }),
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
      createdAt: family.clock.now().toISOString(),
      checklist: [{ id: expect.any(String), text: "Toys", ticked: false }],
    });
    expect(await answered<Task>(call(family, parent, calls.get(task.id)))).toEqual(task);
  });

  it("never sets points through the API", async () => {
    const family = await tasksFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(
      await call(family, parent, calls.create({ title: "Tidy up", points: 10 })),
      400,
      problemTypes.validationFailed,
    );
    const task = await made(family, parent);
    expectProblem(
      await call(family, parent, calls.change(task.id, { points: 10 })),
      400,
      problemTypes.validationFailed,
    );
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
    // Undoing an open task changes nothing, whoever asks.
    expect(await answered<Task>(call(family, sibling, calls.undo(task.id)))).toMatchObject({
      status: "open",
    });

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
    await answered(call(family, parent, calls.undo(task.id)));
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
