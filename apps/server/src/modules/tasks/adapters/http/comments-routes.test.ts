import { randomUUID } from "node:crypto";
import {
  commentAddedEvent,
  commentDeletedEvent,
  mentionToken,
  problemMediaType,
  problemTypes,
  TASKS_MODULE_KEY,
  type MarkTaskDoneResult,
  type NotificationPage,
  type Permission,
  type ProblemType,
  type Task,
  type TaskComment,
  type TaskCommentList,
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

// Comments on tasks and their mentions (docs/tasks/spec.md, Comments), on the same family set-up
// as tasks-routes.test.ts.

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

/** A family whose tasks module records what it publishes, as in tasks-routes.test.ts. */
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
  create: (payload: object): Call => ({ method: "POST", url: "/api/v1/tasks", payload }),
  deleteTask: (taskId: string, scope?: "this" | "series"): Call => ({
    method: "DELETE",
    url: `/api/v1/tasks/${taskId}${scope === undefined ? "" : `?scope=${scope}`}`,
  }),
  done: (taskId: string): Call => ({ method: "PUT", url: `/api/v1/tasks/${taskId}/done` }),
  undo: (taskId: string): Call => ({ method: "DELETE", url: `/api/v1/tasks/${taskId}/done` }),
  comments: (taskId: string): Call => ({ method: "GET", url: `/api/v1/tasks/${taskId}/comments` }),
  comment: (taskId: string, body: unknown): Call => ({
    method: "POST",
    url: `/api/v1/tasks/${taskId}/comments`,
    payload: { body },
  }),
  deleteComment: (taskId: string, commentId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/tasks/${taskId}/comments/${commentId}`,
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

async function made(
  family: Family,
  member: SignedInTestMember,
  payload: object = {},
): Promise<Task> {
  return answered<Task>(call(family, member, calls.create({ title: "Tidy up", ...payload })), 201);
}

async function commented(
  family: Family,
  member: SignedInTestMember,
  taskId: string,
  body: string,
): Promise<TaskComment> {
  return answered<TaskComment>(call(family, member, calls.comment(taskId, body)), 201);
}

async function commentsOn(
  family: Family,
  member: SignedInTestMember,
  taskId: string,
): Promise<TaskComment[]> {
  return (await answered<TaskCommentList>(call(family, member, calls.comments(taskId)))).comments;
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

/** The member's mention notifications. */
async function mentionsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = await answered<NotificationPage>(
    call(family, member, { method: "GET", url: "/api/v1/notifications" }),
  );
  return page.notifications.filter((each) => each.type === `${TASKS_MODULE_KEY}.mentioned`);
}

function mention(member: SignedInTestMember): string {
  return mentionToken(member.member.id);
}

/**
 * A family with an admin Parent, a second Parent and two Children, all with their role's default:
 * a Child has view, so comments but makes no task.
 */
async function household(): Promise<{
  family: TasksFamily;
  admin: SignedInTestMember;
  parent: SignedInTestMember;
  child: SignedInTestMember;
  sibling: SignedInTestMember;
}> {
  const family = await tasksFamily();
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Kid" });
  const sibling = await family.makeSignedInMember({ role: "child", displayName: "Sis" });
  return { family, admin, parent, child, sibling };
}

describe("comments", () => {
  it("are added and listed by a Child with view, trimmed, oldest first", async () => {
    const { family, parent, child } = await household();
    const task = await made(family, parent);
    family.clock.advance({ minutes: 1 });

    const childs = await commented(family, child, task.id, "  On it \n");
    expect(childs).toEqual({
      id: expect.any(String),
      taskId: task.id,
      authorId: child.member.id,
      body: "On it",
      createdAt: family.clock.now().toISOString(),
    });
    family.clock.advance({ minutes: 1 });
    const parents = await commented(family, parent, task.id, `Thanks ${mention(child)}`);

    expect(await commentsOn(family, child, task.id)).toEqual([childs, parents]);
    expect(await commentsOn(family, parent, task.id)).toEqual([childs, parents]);
  });

  it("refuse a member with none on tasks", async () => {
    const { family, admin, parent, child } = await household();
    const task = await made(family, parent);
    const comment = await commented(family, parent, task.id, "Hello");
    await setPermission(family, admin, child, "none");

    for (const request of [
      calls.comments(task.id),
      calls.comment(task.id, "Hi"),
      calls.deleteComment(task.id, comment.id),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.modulePermissionTooLow);
    }
    expect(await commentsOn(family, parent, task.id)).toEqual([comment]);
  });

  it("of another member's private task are not found, nor are a comment on another task or none", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const hidden = await made(family, child, { private: true });
    const comment = await commented(family, child, hidden.id, "Note to self");
    const shared = await made(family, parent);

    for (const member of [parent, admin]) {
      for (const request of [
        calls.comments(hidden.id),
        calls.comment(hidden.id, "Hi"),
        calls.deleteComment(hidden.id, comment.id),
      ]) {
        expectProblem(await call(family, member, request), 404, problemTypes.notFound);
      }
    }
    for (const request of [
      calls.deleteComment(shared.id, comment.id),
      calls.deleteComment(shared.id, randomUUID()),
      calls.comments(randomUUID()),
      calls.comment(randomUUID(), "Hi"),
    ]) {
      expectProblem(await call(family, admin, request), 404, problemTypes.notFound);
    }
    expect(await commentsOn(family, child, hidden.id)).toEqual([comment]);
  });

  it("refuse an empty or too long body, saving nothing", async () => {
    const { family, parent } = await household();
    const task = await made(family, parent);

    for (const body of ["", "   \n ", "x".repeat(2001)]) {
      expectProblem(
        await call(family, parent, calls.comment(task.id, body)),
        422,
        problemTypes.validationFailed,
      );
    }
    expectProblem(
      await call(family, parent, calls.comment(task.id, 5)),
      400,
      problemTypes.validationFailed,
    );
    const longest = await commented(family, parent, task.id, ` ${"x".repeat(2000)} `);
    expect(longest.body).toHaveLength(2000);
    expect(await commentsOn(family, parent, task.id)).toEqual([longest]);
  });

  it("refuse a mention of someone who isn't a member, and accept a removed member", async () => {
    const { family, admin, parent, child } = await household();
    const task = await made(family, parent);
    const stranger = await (await tasksFamily()).makeSignedInMember({ role: "parent" });

    for (const memberId of [randomUUID(), stranger.member.id]) {
      expectProblem(
        await call(
          family,
          parent,
          calls.comment(task.id, `${mention(child)} and ${mentionToken(memberId)}`),
        ),
        422,
        problemTypes.unknownMention,
      );
    }
    expect(await commentsOn(family, parent, task.id)).toEqual([]);
    expect(await mentionsOf(family, child)).toEqual([]);

    await removeMember(family, admin, child);
    const comment = await commented(family, parent, task.id, `Thanks to ${mention(child)}`);
    expect(await commentsOn(family, parent, task.id)).toEqual([comment]);
    // Text that only looks like a mention is text.
    await commented(family, parent, task.id, "<@nobody> <@> @Kid");
  });

  it("are deleted by their author, a Parent or an admin, never by another Child", async () => {
    const { family, admin, parent, child, sibling } = await household();
    const task = await made(family, parent);
    const byChild = async (): Promise<TaskComment> => commented(family, child, task.id, "Mine");

    const first = await byChild();
    expectProblem(
      await call(family, sibling, calls.deleteComment(task.id, first.id)),
      403,
      problemTypes.forbidden,
    );
    for (const member of [child, parent, admin]) {
      const comment = member === child ? first : await byChild();
      expect(
        (await call(family, member, calls.deleteComment(task.id, comment.id))).statusCode,
      ).toBe(204);
      expectProblem(
        await call(family, member, calls.deleteComment(task.id, comment.id)),
        404,
        problemTypes.notFound,
      );
    }
    expect(await commentsOn(family, parent, task.id)).toEqual([]);
  });

  it("of a removed member stay on a shared task", async () => {
    const { family, admin, parent, child } = await household();
    const task = await made(family, parent);
    const comment = await commented(family, child, task.id, "Done half");

    await removeMember(family, admin, child);

    expect(await commentsOn(family, parent, task.id)).toEqual([comment]);
  });
});

describe("comments' live events", () => {
  it("reach everyone with view for a shared task, and only the owner for a private one", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const shared = await made(family, parent);
    const hidden = await made(family, child, { private: true });
    family.published.splice(0);

    const onShared = await commented(family, child, shared.id, "Hi");
    expect(
      (await call(family, parent, calls.deleteComment(shared.id, onShared.id))).statusCode,
    ).toBe(204);
    const onHidden = await commented(family, child, hidden.id, "Me");
    expect(
      (await call(family, child, calls.deleteComment(hidden.id, onHidden.id))).statusCode,
    ).toBe(204);
    // A refused comment publishes nothing.
    expectProblem(
      await call(family, parent, calls.comment(shared.id, mentionToken(randomUUID()))),
      422,
      problemTypes.unknownMention,
    );

    const toModule: PublishOptions = { audience: { kind: "module" } };
    const toOwner: PublishOptions = { audience: { kind: "members", memberIds: [child.member.id] } };
    expect(family.published).toEqual([
      {
        event: { type: commentAddedEvent.type, taskId: shared.id, commentId: onShared.id },
        options: toModule,
      },
      {
        event: { type: commentDeletedEvent.type, taskId: shared.id, commentId: onShared.id },
        options: toModule,
      },
      {
        event: { type: commentAddedEvent.type, taskId: hidden.id, commentId: onHidden.id },
        options: toOwner,
      },
      {
        event: { type: commentDeletedEvent.type, taskId: hidden.id, commentId: onHidden.id },
        options: toOwner,
      },
    ]);
  });
});

describe("mentions", () => {
  it("tell each mentioned member who sees the task once, never the author nor one with none", async () => {
    const { family, admin, parent, child, sibling } = await household();
    const task = await made(family, parent, { title: "Dishes" });
    await setPermission(family, admin, sibling, "none");

    const comment = await commented(
      family,
      parent,
      task.id,
      `${mention(child)} ${mention(parent)} ${mention(sibling)} and again ${mention(child)}`,
    );

    expect(await mentionsOf(family, child)).toEqual([
      expect.objectContaining({
        type: "tasks.mentioned",
        moduleKey: TASKS_MODULE_KEY,
        itemId: comment.id,
        titleKey: "notifications.mentioned.title",
        bodyKey: "notifications.mentioned.body",
        params: { authorName: "Mum", taskTitle: "Dishes" },
        link: `/tasks/${task.id}`,
      }),
    ]);
    expect(await mentionsOf(family, parent)).toEqual([]);
    await setPermission(family, admin, sibling, "view");
    expect(await mentionsOf(family, sibling)).toEqual([]);
    expect(await mentionsOf(family, admin)).toEqual([]);
  });

  it("on a private task tell nobody, as only its owner sees it", async () => {
    const { family, admin, parent, child } = await household();
    await setPermission(family, admin, child, "edit");
    const hidden = await made(family, child, { private: true });

    await commented(family, child, hidden.id, `Ask ${mention(parent)}`);

    expect(await mentionsOf(family, parent)).toEqual([]);
  });

  it("are taken back once the comment is deleted", async () => {
    const { family, parent, child, sibling } = await household();
    const task = await made(family, parent);
    const comment = await commented(
      family,
      parent,
      task.id,
      `${mention(child)} ${mention(sibling)}`,
    );
    const kept = await commented(family, parent, task.id, mention(child));

    expect((await call(family, parent, calls.deleteComment(task.id, comment.id))).statusCode).toBe(
      204,
    );

    expect((await mentionsOf(family, child)).map((each) => each.itemId)).toEqual([kept.id]);
    expect(await mentionsOf(family, sibling)).toEqual([]);
  });

  it("are taken back once the task is deleted, its comments with it", async () => {
    const { family, parent, child } = await household();
    const task = await made(family, parent);
    await commented(family, parent, task.id, mention(child));
    await commented(family, parent, task.id, `Again ${mention(child)}`);
    expect(await mentionsOf(family, child)).toHaveLength(2);

    expect((await call(family, parent, calls.deleteTask(task.id))).statusCode).toBe(204);

    expect(await mentionsOf(family, child)).toEqual([]);
    expectProblem(await call(family, parent, calls.comments(task.id)), 404, problemTypes.notFound);
  });
});

describe("comments on recurring tasks", () => {
  // The family's clock starts on Sunday 2026-03-01, 09:00 UTC, the family's time zone.
  const daily: TaskRepeat = { unit: "day", interval: 1, ends: { kind: "never" } };

  it("stay on the copy they were written on, the next copy starting with none", async () => {
    const { family, parent, child } = await household();
    const first = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });
    const comment = await commented(family, child, first.id, "Done");

    const { nextTaskId } = await answered<MarkTaskDoneResult>(
      call(family, parent, calls.done(first.id)),
    );

    expect(nextTaskId).not.toBeNull();
    expect(await commentsOn(family, parent, first.id)).toEqual([comment]);
    expect(await commentsOn(family, parent, nextTaskId ?? "")).toEqual([]);
  });

  it("don't count as changing the next copy: undoing done removes it, taking its mentions back", async () => {
    const { family, parent, child } = await household();
    const first = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });
    const { nextTaskId } = await answered<MarkTaskDoneResult>(
      call(family, parent, calls.done(first.id)),
    );
    const next = nextTaskId ?? "";
    await commented(family, parent, next, mention(child));
    expect(await mentionsOf(family, child)).toHaveLength(1);

    expect(
      await answered<UndoTaskDoneResult>(call(family, parent, calls.undo(first.id))),
    ).toMatchObject({ nextTask: "removed" });

    expect(await mentionsOf(family, child)).toEqual([]);
  });

  it("go with the series' open copies when the series is deleted, their mentions taken back", async () => {
    const { family, parent, child } = await household();
    const first = await made(family, parent, { dueDate: "2026-03-01", repeat: daily });
    await commented(family, parent, first.id, mention(child));

    expect((await call(family, parent, calls.deleteTask(first.id, "series"))).statusCode).toBe(204);

    expect(await mentionsOf(family, child)).toEqual([]);
  });
});
