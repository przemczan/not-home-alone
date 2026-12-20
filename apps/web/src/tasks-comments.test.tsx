import {
  addCommentSchema,
  commentAddedEvent,
  commentDeletedEvent,
  mentionToken,
  problemTypes,
  type Member,
  type Permission,
  type Task,
  type TaskComment,
} from "@nothomealone/contracts";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { taskCommentsQueryKey } from "./api/tasks.ts";
import { surfaces } from "./surfaces.ts";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const CLEO = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const GONE = "9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f";
const TASK_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const COMMENT_ONE = "4fad8152-6071-4f90-a132-4d5e6f708192";
const COMMENT_TWO = "50be9263-7182-4a01-b243-5e6f708192a3";
const COMMENT_THREE = "61cfa374-8293-4b12-8354-6f708192a3b4";
const AT = "2026-12-12T10:00:00.000Z";
/** A comment from a year gone, which shows its whole date whenever the test runs. */
const LAST_YEAR = "2025-06-01T10:00:00.000Z";

const member = (
  id: string,
  displayName: string,
  role: Member["role"],
  overrides: Partial<Member> = {},
): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role,
  isAdmin: role === "parent",
  state: "active",
  colour: "green",
  customColour: null,
  avatarUrl: null,
  birthday: null,
  ...overrides,
});

const members: readonly Member[] = [
  member(ANNA, "Anna", "parent"),
  member(BEN, "Ben", "child"),
  member(CLEO, "Cleo", "child", { state: "removed", username: `removed:${CLEO}` }),
];

const task = (overrides: Partial<Task> = {}): Task => ({
  id: TASK_ID,
  title: "Feed the cat",
  description: "",
  category: "pet-care",
  priority: "medium",
  assigneeId: BEN,
  private: false,
  ownerId: ANNA,
  dueDate: null,
  dueTime: null,
  points: 0,
  status: "open",
  doneBy: null,
  doneAt: null,
  pointsMemberId: null,
  pointsAdded: 0,
  approvedBy: null,
  approvedAt: null,
  sentBack: null,
  createdAt: AT,
  checklist: [],
  repeat: null,
  seriesId: null,
  ...overrides,
});

const comment = (overrides: Partial<TaskComment> = {}): TaskComment => ({
  id: COMMENT_ONE,
  taskId: TASK_ID,
  authorId: ANNA,
  body: "Hello",
  createdAt: LAST_YEAR,
  ...overrides,
});

/** Ben, a Child, as the member signed in. */
const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

const commentsUrl = `/api/v1/tasks/${TASK_ID}/comments`;

/** The server's answers the task's screen needs, with its comments. */
function taskApi(
  comments: () => readonly TaskComment[],
  {
    permission = "edit",
    signedIn = {},
    shown = task(),
  }: {
    permission?: Permission;
    signedIn?: Parameters<typeof signedInAs>[0];
    shown?: Task;
  } = {},
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(signedIn),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "tasks", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    "GET /api/v1/tasks/assignees": () => ({
      assignees: [
        { memberId: ANNA, displayName: "Anna" },
        { memberId: BEN, displayName: "Ben" },
      ],
    }),
    [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
    [`GET ${commentsUrl}`]: () => ({ comments: comments() }),
  };
}

/** The comments section, and its comments in the order shown. */
async function commentRows() {
  const section = await screen.findByRole("region", { name: "Comments" });
  const list = await within(section).findByRole("list");
  return within(list)
    .getAllByRole("listitem")
    .map((row) => within(row));
}

describe("a task's comments", () => {
  it("lists them oldest first, each mention as @Name, a removed member marked, an unknown one named so", async () => {
    stubApi(
      taskApi(() => [
        comment({ body: `${mentionToken(BEN)} can you feed her tonight?` }),
        comment({
          id: COMMENT_TWO,
          authorId: BEN,
          body: `Yes, ask ${mentionToken(CLEO)} and ${mentionToken(GONE)} too`,
          createdAt: "2025-06-01T11:30:00.000Z",
        }),
        comment({ id: COMMENT_THREE, authorId: CLEO, body: "I left" }),
      ]),
    );
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 2, name: "Comments" })).toBeVisible();
    const [first, second, third] = await commentRows();
    expect(first!.getByText("Anna")).toBeVisible();
    expect(first!.getByText("@Ben")).toBeVisible();
    expect(first!.getByText(/can you feed her tonight\?/)).toBeVisible();
    expect(first!.getByText(/^Jun 1, 2025/)).toHaveAttribute("datetime", LAST_YEAR);
    expect(second!.getByText("Ben")).toBeVisible();
    expect(second!.getByText("@Cleo (removed)")).toBeVisible();
    expect(second!.getByText("@someone no longer in the family")).toBeVisible();
    expect(third!.getByText("Cleo (removed)")).toBeVisible();
  });

  it("shows the time alone of a comment written today", async () => {
    const now = new Date().toISOString();
    stubApi(taskApi(() => [comment({ createdAt: now })]));
    renderApp(`/tasks/${TASK_ID}`, surfaces);
    const [today] = await commentRows();
    expect(today!.getByText(/^\d{1,2}:\d{2}\s[AP]M$/)).toHaveAttribute("datetime", now);
  });

  it("says so when there are none", async () => {
    stubApi(taskApi(() => []));
    renderApp(`/tasks/${TASK_ID}`, surfaces);
    expect(await screen.findByText("No comments yet.")).toBeVisible();
  });

  it("sends a comment with a mention as its token, and lists it", async () => {
    let comments: TaskComment[] = [];
    const calls = stubApi({
      ...taskApi(() => comments),
      [`POST ${commentsUrl}`]: (call) => {
        const { body } = addCommentSchema.parse(call.body);
        comments = [comment({ body })];
        return Response.json(comments[0], { status: 201 });
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "@Be");
    expect(await screen.findByRole("option", { name: "Ben" })).toBeVisible();
    await user.keyboard("{Enter}");
    await user.type(box, "please feed the cat");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(box).toHaveValue("");
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      body: `${mentionToken(BEN)} please feed the cat`,
    });
    const [sent] = await commentRows();
    expect(sent!.getByText("@Ben")).toBeVisible();
  });

  it("offers everyone the task can be given to but the writer", async () => {
    stubApi(taskApi(() => []));
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);
    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "@");
    expect(await screen.findByRole("option", { name: "Ben" })).toBeVisible();
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("offers nobody to mention on a private task", async () => {
    stubApi(taskApi(() => [], { shown: task({ private: true, assigneeId: ANNA }) }));
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);
    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "@");
    expect(box).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("option")).toBeNull();
  });

  it.each([
    [problemTypes.unknownMention, "Someone you mentioned is no longer in the family."],
    [problemTypes.validationFailed, "A comment needs 1 to 2,000 characters."],
    ["/problems/internal", "The comment couldn't be sent. Try again."],
  ])("keeps the text and says why sending failed: %s", async (type, message) => {
    stubApi({
      ...taskApi(() => []),
      [`POST ${commentsUrl}`]: () => problem(type, type === "/problems/internal" ? 500 : 422),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    const box = await screen.findByRole("combobox", { name: "Comment" });
    await user.type(box, "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(new RegExp(`^${escape(message)}`))).toBeVisible();
    expect(box).toHaveValue("Hello");
  });

  it("lets a Child delete their own comment alone", async () => {
    stubApi(
      taskApi(() => [comment(), comment({ id: COMMENT_TWO, authorId: BEN, body: "Mine" })], {
        permission: "view",
        signedIn: asBen,
      }),
    );
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    const [annas, bens] = await commentRows();
    expect(annas!.queryByRole("button", { name: "Delete comment" })).toBeNull();
    expect(bens!.getByRole("button", { name: "Delete comment" })).toBeVisible();
  });

  it("lets a Parent delete anyone's comment, once they confirm", async () => {
    let comments = [comment({ authorId: BEN, body: "Done soon" })];
    const calls = stubApi({
      ...taskApi(() => comments, { signedIn: { isAdmin: false } }),
      [`DELETE ${commentsUrl}/${COMMENT_ONE}`]: () => {
        comments = [];
        return new Response(null, { status: 204 });
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    const [bens] = await commentRows();
    await user.click(bens!.getByRole("button", { name: "Delete comment" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this comment?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(bens!.getByRole("button", { name: "Delete comment" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this comment?" })).getByRole(
        "button",
        { name: "Delete the comment" },
      ),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("No comments yet.")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `${commentsUrl}/${COMMENT_ONE}`,
    ]);
  });

  it("says when a comment can't be deleted", async () => {
    stubApi({
      ...taskApi(() => [comment()]),
      [`DELETE ${commentsUrl}/${COMMENT_ONE}`]: () => problem(problemTypes.forbidden, 403),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    const [annas] = await commentRows();
    await user.click(annas!.getByRole("button", { name: "Delete comment" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this comment?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete the comment" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Only the comment's author, a Parent or an admin can delete it.",
    );
  });

  it("refetches the comments when the server says one was added", async () => {
    let callbacks: LiveUpdatesCallbacks | undefined;
    const createClient: LiveUpdatesClientFactory = (given) => {
      callbacks = given;
      return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
    };
    let comments: TaskComment[] = [];
    stubApi(taskApi(() => comments));
    renderApp(`/tasks/${TASK_ID}`, surfaces, createClient);
    expect(await screen.findByText("No comments yet.")).toBeVisible();

    comments = [comment({ body: "Fresh from another tab" })];
    act(() => {
      callbacks?.onEvent({
        type: commentAddedEvent.type,
        occurredAt: AT,
        sequence: 5,
        taskId: TASK_ID,
        commentId: COMMENT_ONE,
      });
    });
    expect(await screen.findByText("Fresh from another tab")).toBeVisible();
  });
});

describe("the live queries of comments", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it.each([commentAddedEvent.type, commentDeletedEvent.type])(
    "%s refetches that task's comments alone",
    (type) => {
      const queriesOf = tasksSurface.liveQueries?.[type];
      expect(queriesOf?.({ ...base, type, taskId: TASK_ID, commentId: COMMENT_ONE })).toEqual([
        taskCommentsQueryKey(TASK_ID),
      ]);
    },
  );
});

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
