import {
  problemTypes,
  taskChangedEvent,
  taskCreatedEvent,
  taskDeletedEvent,
  taskDoneEvent,
  taskShownEvent,
  taskUndoneEvent,
  type Member,
  type Permission,
  type Task,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { taskQueryKey, tasksQueryKey } from "./api/tasks.ts";
import { surfaces } from "./surfaces.ts";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const CLEO = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const TASK_ID = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OTHER_TASK_ID = "4fad8152-6071-4f90-a132-4d5e6f708192";
const DONE_TASK_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const OLD_TASK_ID = "61cfa374-8293-4b12-8354-6f708192a3b4";
const STEP_ONE = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const STEP_TWO = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const AT = "2026-12-12T10:00:00.000Z";

const members: readonly Member[] = [
  {
    id: ANNA,
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    state: "active",
    colour: "orange",
    avatarUrl: null,
    birthday: null,
  },
  {
    id: BEN,
    username: "ben",
    displayName: "Ben",
    role: "child",
    isAdmin: false,
    state: "active",
    colour: "green",
    avatarUrl: null,
    birthday: null,
  },
  {
    id: CLEO,
    username: `removed:${CLEO}`,
    displayName: "Cleo",
    role: "child",
    isAdmin: false,
    state: "removed",
    colour: "blue",
    avatarUrl: null,
    birthday: null,
  },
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

const steps = [
  { id: STEP_ONE, text: "Wash the bowl", ticked: true },
  { id: STEP_TWO, text: "Fill the bowl", ticked: false },
];

/** Ben, a Child, as the member signed in. */
const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

/** The server's answers every screen needs, with the member and their permission on tasks. */
function platform(
  permission: Permission = "edit",
  member: Parameters<typeof signedInAs>[0] = {},
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(member),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "tasks", on: true, requires: [], permission },
        { key: "rewards", on: true, requires: ["tasks"], permission },
      ],
    }),
    "GET /api/v1/members": () => ({ members }),
    // The task's screen lists its comments, which these tests leave empty.
    [`GET /api/v1/tasks/${TASK_ID}/comments`]: () => ({ comments: [] }),
    "GET /api/v1/tasks/assignees": () => ({
      assignees: [
        { memberId: ANNA, displayName: "Anna" },
        { memberId: BEN, displayName: "Ben" },
      ],
    }),
  };
}

it("is the app's registered surface", () => {
  expect(surfaces).toContain(tasksSurface);
});

describe("the tasks screen", () => {
  it("shows My tasks first, and switches between the views", async () => {
    const calls = stubApi({
      ...platform(),
      "GET /api/v1/tasks": (call) => {
        switch (call.query.get("view")) {
          case "mine":
            return { tasks: [task({ assigneeId: ANNA })], nextCursor: null };
          case "all":
            return {
              tasks: [
                task({ assigneeId: ANNA }),
                task({ id: OTHER_TASK_ID, title: "Rake the leaves", assigneeId: null }),
              ],
              nextCursor: null,
            };
          default:
            return call.query.get("cursor") === "page-2"
              ? {
                  tasks: [task({ id: OLD_TASK_ID, title: "Old chore", status: "done" })],
                  nextCursor: null,
                }
              : {
                  tasks: [task({ id: DONE_TASK_ID, title: "Homework", status: "done" })],
                  nextCursor: "page-2",
                };
        }
      },
    });
    const { user } = renderApp("/tasks", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
    const tabs = within(screen.getByRole("tablist", { name: "Which tasks" }));
    expect(tabs.getByRole("tab", { name: "My tasks" })).toHaveAttribute("aria-selected", "true");
    const mine = await screen.findByRole("list", { name: "My tasks" });
    expect(within(mine).getByRole("link", { name: /^Feed the cat/ })).toHaveAttribute(
      "href",
      `/tasks/${TASK_ID}`,
    );

    await user.click(tabs.getByRole("tab", { name: "All" }));
    const all = await screen.findByRole("list", { name: "All" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(2);
    expect(within(all).getByRole("link", { name: /^Rake the leaves/ })).toBeVisible();

    await user.click(tabs.getByRole("tab", { name: "Completed" }));
    const completed = await screen.findByRole("list", { name: "Completed" });
    expect(within(completed).getByRole("link", { name: /^Homework/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(await within(completed).findByRole("link", { name: /^Old chore/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(
      calls.filter((call) => call.path === "/api/v1/tasks").map((call) => call.query.toString()),
    ).toEqual(["view=mine", "view=all", "view=completed", "view=completed&cursor=page-2"]);
  });

  it("shows each card's category, priority, assignee, due date, steps and privacy", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () => ({
        tasks: [
          task({
            priority: "high",
            assigneeId: BEN,
            dueDate: "2026-12-14",
            dueTime: "17:30",
            checklist: steps,
          }),
          task({
            id: OTHER_TASK_ID,
            title: "Rake the leaves",
            category: "outdoor",
            assigneeId: null,
          }),
          task({ id: OLD_TASK_ID, title: "Tidy up", category: "cleaning", assigneeId: CLEO }),
          task({ id: DONE_TASK_ID, title: "Diary", private: true, assigneeId: ANNA }),
        ],
        nextCursor: null,
      }),
    });
    renderApp("/tasks", surfaces);

    const cards = within(await screen.findByRole("list", { name: "My tasks" })).getAllByRole(
      "listitem",
    );
    const [cat, leaves, tidy, diary] = cards.map((card) => within(card));
    expect(cat!.getByText("Pet care")).toBeVisible();
    expect(cat!.getByText("High priority")).toBeVisible();
    expect(await cat!.findByText("Ben")).toBeVisible();
    expect(cat!.getByRole("img", { name: "Ben", hidden: true })).toBeInTheDocument();
    expect(cat!.getByText(/^Due Dec 14, 2026 at /)).toBeVisible();
    expect(cat!.getByText("1 of 2 steps")).toBeVisible();
    expect(cat!.queryByText("Private")).toBeNull();
    expect(leaves!.getByText("Anyone")).toBeVisible();
    expect(leaves!.getByText("Outdoor")).toBeVisible();
    expect(leaves!.queryByText(/steps$/)).toBeNull();
    expect(tidy!.getByText("Cleo (removed)")).toBeVisible();
    expect(diary!.getByText("Private")).toBeVisible();
  });

  it("says when a view is empty", async () => {
    stubApi({ ...platform(), "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }) });
    const { user } = renderApp("/tasks", surfaces);

    expect(await screen.findByText("Nothing to do. Tasks given to you show here.")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "All" }));
    expect(await screen.findByText("There are no open tasks.")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Completed" }));
    expect(await screen.findByText("No task is done yet.")).toBeVisible();
  });

  it("offers Add task to a member with edit alone", async () => {
    stubApi({ ...platform("edit"), "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }) });
    renderApp("/tasks", surfaces);
    expect(await screen.findByRole("link", { name: "Add task" })).toHaveAttribute(
      "href",
      "/tasks/new",
    );
  });

  it("hides Add task from a member who may only view", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    renderApp("/tasks", surfaces);
    expect(await screen.findByText("Nothing to do. Tasks given to you show here.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add task" })).toBeNull();
  });
});

describe("the task screen", () => {
  it("lets a Child with view mark their own task done and tick its steps, and nothing else", async () => {
    let shown = task({ checklist: steps });
    const calls = stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PUT /api/v1/tasks/${TASK_ID}/checklist/${STEP_TWO}/ticked`]: () => {
        shown = { ...shown, checklist: steps.map((step) => ({ ...step, ticked: true })) };
        return shown;
      },
      [`PUT /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = { ...shown, status: "done", doneBy: BEN, doneAt: AT };
        return { ...shown, nextTaskId: null };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cat" })).toBeVisible();
    expect(screen.getByRole("link", { name: "All tasks" })).toHaveAttribute("href", "/tasks");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Wash the bowl" })).toBeChecked();
    expect(screen.getByText("1 of 2 steps")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Fill the bowl" }));
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Fill the bowl" })).toBeChecked();
    });
    expect(screen.getByText("2 of 2 steps")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Undo" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(await screen.findByText("Done by Ben")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.path)).toEqual([
      `/api/v1/tasks/${TASK_ID}/checklist/${STEP_TWO}/ticked`,
      `/api/v1/tasks/${TASK_ID}/done`,
    ]);
  });

  it("shows a Child with view another's task without Done, and with steps they can't tick", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ assigneeId: ANNA, checklist: steps }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("checkbox", { name: "Fill the bowl" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Wash the bowl" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("offers Undo to a Child only on a task they marked done", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ status: "done", doneBy: ANNA, doneAt: AT }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Done by Anna")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("lets a Parent undo anyone's done task", async () => {
    let shown = task({ status: "done", doneBy: BEN, doneAt: AT });
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`DELETE /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = task();
        return { ...shown, nextTask: "none" };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("button", { name: "Done" })).toBeVisible();
  });

  it("deletes the task once confirmed, and goes back to the tasks", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task(),
      [`DELETE /api/v1/tasks/${TASK_ID}`]: () => new Response(null, { status: 204 }),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    const { user, router } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this task?" });
    expect(dialog).toHaveAccessibleDescription(
      "“Feed the cat” is deleted for everyone. This can't be undone.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Delete the task" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/tasks");
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  it("lets the owner of a private task share it", async () => {
    let shown = task({ private: true, assigneeId: ANNA });
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PUT /api/v1/tasks/${TASK_ID}/shared`]: () => {
        shown = { ...shown, private: false };
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Only you see this task.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Share with the family" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Share with the family" })).toBeNull();
    });
    expect(screen.queryByText("Private")).toBeNull();
    expect(calls.some((call) => call.method === "PUT")).toBe(true);
  });

  it("says when the task no longer exists", async () => {
    stubApi(platform());
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("alert")).toHaveTextContent("This task no longer exists.");
  });
});

describe("the task form", () => {
  it("makes a task with a checklist, then opens it", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () => Response.json(task({ title: "Bake a cake" }), { status: 201 }),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ title: "Bake a cake" }),
    });
    const { user, router } = renderApp("/tasks/new", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "New task" })).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "Title" }), "  Bake a cake ");
    await user.type(screen.getByRole("textbox", { name: "Description" }), "For Sunday");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "Cooking");
    await user.selectOptions(screen.getByRole("combobox", { name: "Priority" }), "High");
    expect(await screen.findByRole("option", { name: "Ben" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Given to" }), "Ben");
    const time = screen.getByLabelText("Due time");
    expect(time).toBeDisabled();
    await user.type(screen.getByLabelText("Due date"), "2026-12-20");
    expect(time).toBeEnabled();
    await user.type(time, "16:00");

    await user.click(screen.getByRole("button", { name: "Add a step" }));
    await user.type(screen.getByRole("textbox", { name: "Step 1" }), "Buy flour");
    await user.click(screen.getByRole("button", { name: "Add a step" }));
    await user.type(screen.getByRole("textbox", { name: "Step 2" }), "Bake");
    await user.click(screen.getByRole("button", { name: "Add a step" }));
    await user.click(screen.getByRole("button", { name: "Remove step 3" }));
    await user.click(screen.getByRole("button", { name: "Make the task" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/tasks/${TASK_ID}`);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Bake a cake",
      description: "For Sunday",
      category: "cooking",
      priority: "high",
      assigneeId: BEN,
      dueDate: "2026-12-20",
      dueTime: "16:00",
      checklist: [{ text: "Buy flour" }, { text: "Bake" }],
      repeat: null,
      points: 0,
    });
  });

  it("hides whom a private task is for, and makes it private", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () =>
        Response.json(task({ private: true, assigneeId: ANNA }), { status: 201 }),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Diary");
    expect(screen.getByRole("combobox", { name: "Given to" })).toBeVisible();
    await user.click(screen.getByRole("switch", { name: "Private" }));
    expect(screen.queryByRole("combobox", { name: "Given to" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Make the task" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      title: "Diary",
      description: "",
      category: "other",
      priority: "medium",
      private: true,
      dueDate: null,
      dueTime: null,
      checklist: [],
      repeat: null,
    });
  });

  it("says when the task can't be given to that member", async () => {
    stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () => problem(problemTypes.assigneeNotAllowed, 422),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Walk the dog");
    expect(await screen.findByRole("option", { name: "Ben" })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Given to" }), "Ben");
    await user.click(screen.getByRole("button", { name: "Make the task" }));

    expect(await screen.findByText("The task can't be given to this member.")).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Given to" })).toHaveAccessibleDescription(
      "The task can't be given to this member.",
    );
  });

  it("edits a task, sending what changed and keeping the kept steps' ids", async () => {
    let shown = task({ checklist: steps });
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => {
        shown = task({
          title: "Feed the cats",
          checklist: [
            { id: STEP_TWO, text: "Fill both bowls", ticked: false },
            { id: STEP_ONE, text: "Clean up", ticked: false },
          ],
        });
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    await user.type(title, "s");
    await user.click(screen.getByRole("button", { name: "Remove step 1" }));
    const step = screen.getByRole("textbox", { name: "Step 1" });
    await user.clear(step);
    await user.type(step, "Fill both bowls");
    await user.click(screen.getByRole("button", { name: "Add a step" }));
    await user.type(screen.getByRole("textbox", { name: "Step 2" }), "Clean up");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cats" })).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      title: "Feed the cats",
      checklist: [{ id: STEP_TWO, text: "Fill both bowls" }, { text: "Clean up" }],
    });
  });
});

describe("recurring tasks", () => {
  const SERIES_ID = "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8";
  const NEXT_TASK_ID = "b614f8c9-d7e8-4a67-98a9-b4c5d6e7f809";
  const weekly: TaskRepeat = {
    unit: "week",
    interval: 2,
    weekdays: [1, 4],
    ends: { kind: "on", date: "2026-12-31" },
  };
  const daily: TaskRepeat = { unit: "day", interval: 1, ends: { kind: "after", times: 5 } };
  /** A copy of a weekly series, due on a Thursday. */
  const copy = (overrides: Partial<Task> = {}) =>
    task({ dueDate: "2026-12-17", repeat: weekly, seriesId: SERIES_ID, ...overrides });

  it("keeps Repeat and Ends off until a due date is set, and clears the repeat with it", async () => {
    stubApi(platform("edit"));
    const { user } = renderApp("/tasks/new", surfaces);

    const repeat = await screen.findByRole("combobox", { name: "Repeat" });
    expect(repeat).toBeDisabled();
    expect(repeat).toHaveAccessibleDescription("Choose a due date first.");
    expect(screen.getByRole("combobox", { name: "Ends" })).toBeDisabled();

    const dueDate = screen.getByLabelText("Due date");
    await user.type(dueDate, "2026-12-17");
    expect(repeat).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Ends" })).toBeDisabled();
    await user.selectOptions(repeat, "Days");
    expect(screen.getByRole("spinbutton", { name: "Every" })).toHaveValue(1);
    expect(screen.getByRole("combobox", { name: "Ends" })).toBeEnabled();

    await user.clear(dueDate);
    expect(repeat).toBeDisabled();
    expect(repeat).toHaveValue("");
    expect(screen.queryByRole("spinbutton", { name: "Every" })).toBeNull();
  });

  it("starts a weekly repeat on the due date's weekday, and sends the rule", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () => Response.json(copy(), { status: 201 }),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => copy(),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Water the plants");
    await user.type(screen.getByLabelText("Due date"), "2026-12-17");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeat" }), "Weeks");
    const days = within(screen.getByRole("group", { name: "On" }));
    expect(days.getAllByRole("button")).toHaveLength(7);
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "true");
    // The last weekday chosen stays chosen.
    await user.click(days.getByRole("button", { name: "Thu" }));
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "true");
    await user.click(days.getByRole("button", { name: "Mon" }));
    await user.click(days.getByRole("button", { name: "Tue" }));
    await user.click(days.getByRole("button", { name: "Tue" }));
    expect(days.getByRole("button", { name: "Mon" })).toHaveAttribute("aria-pressed", "true");
    expect(days.getByRole("button", { name: "Tue" })).toHaveAttribute("aria-pressed", "false");
    const every = screen.getByRole("spinbutton", { name: "Every" });
    await user.clear(every);
    await user.type(every, "2");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Ends" }),
      "After a number of times",
    );
    const times = screen.getByRole("spinbutton", { name: "How many times" });
    await user.clear(times);
    await user.type(times, "5");
    await user.click(screen.getByRole("button", { name: "Make the task" }));

    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      dueDate: "2026-12-17",
      repeat: { unit: "week", interval: 2, weekdays: [1, 4], ends: { kind: "after", times: 5 } },
    });
  });

  it("starts a monthly repeat on the due date's day", async () => {
    stubApi(platform("edit"));
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByLabelText("Due date"), "2026-12-17");
    await user.selectOptions(screen.getByRole("combobox", { name: "Repeat" }), "Months");
    expect(screen.getByRole("spinbutton", { name: "Day of the month" })).toHaveValue(17);
  });

  it("shows how a task repeats on its card and its page", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () => ({
        tasks: [copy(), task({ id: OTHER_TASK_ID, title: "Walk the dog", repeat: daily })],
        nextCursor: null,
      }),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => copy(),
    });
    const { user } = renderApp("/tasks", surfaces);

    const [plants, dog] = within(await screen.findByRole("list", { name: "My tasks" }))
      .getAllByRole("listitem")
      .map((card) => within(card));
    expect(plants!.getByText("Every 2 weeks on Mon, Thu until Dec 31, 2026")).toBeVisible();
    expect(dog!.getByText("Every day, 5 times")).toBeVisible();

    await user.click(plants!.getByRole("link"));
    expect(await screen.findByText("Repeats")).toBeVisible();
    expect(screen.getByText("Every 2 weeks on Mon, Thu until Dec 31, 2026")).toBeVisible();
  });

  it("shows a recurring task's rule when editing it, and stops it with Doesn't repeat", async () => {
    let shown = copy();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => {
        shown = task({ dueDate: "2026-12-17" });
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const repeat = screen.getByRole("combobox", { name: "Repeat" });
    expect(repeat).toHaveValue("week");
    expect(screen.getByRole("spinbutton", { name: "Every" })).toHaveValue(2);
    const days = within(screen.getByRole("group", { name: "On" }));
    expect(days.getByRole("button", { name: "Mon" })).toHaveAttribute("aria-pressed", "true");
    expect(days.getByRole("button", { name: "Thu" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox", { name: "Ends" })).toHaveValue("on");
    expect(screen.getByLabelText(/^Last day/)).toHaveValue("2026-12-31");

    await user.selectOptions(repeat, "Doesn't repeat");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("button", { name: "Edit" })).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ repeat: null });
  });

  it("leaves the repeat out of an edit that keeps it", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => copy(),
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => copy({ title: "Feed the cats" }),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.type(screen.getByRole("textbox", { name: "Title" }), "s");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cats" })).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
      title: "Feed the cats",
    });
  });

  it.each([
    ["This task only", "this"],
    ["The whole series", "series"],
  ] as const)("deletes %s once asked, sending scope %s", async (choice, scope) => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => copy(),
      [`DELETE /api/v1/tasks/${TASK_ID}`]: () => new Response(null, { status: 204 }),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    const { user, router } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this repeating task?" });
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Delete the task" })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: choice }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/tasks");
    });
    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes.map((call) => call.query.get("scope"))).toEqual([scope]);
  });

  it("says when the next copy is due once the task is done", async () => {
    let shown = copy({ assigneeId: ANNA, dueDate: "2026-12-12", repeat: daily });
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PUT /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = { ...shown, status: "done", doneBy: ANNA, doneAt: AT };
        return { ...shown, nextTaskId: NEXT_TASK_ID };
      },
      [`GET /api/v1/tasks/${NEXT_TASK_ID}`]: () =>
        copy({ id: NEXT_TASK_ID, assigneeId: ANNA, dueDate: "2026-12-13", repeat: daily }),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Done" }));
    expect(await screen.findByText("The next one is on the list")).toBeVisible();
    expect(screen.getByText("Due Dec 13, 2026")).toBeVisible();
  });

  it("says when an undo kept the next copy, as someone changed it", async () => {
    let shown = copy({ status: "done", doneBy: ANNA, doneAt: AT });
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`DELETE /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = copy();
        return { ...shown, nextTask: "kept" };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByText("The next one was kept")).toBeVisible();
    expect(screen.getByText("Someone changed it, so it stays on the list.")).toBeVisible();
  });
});

describe("the surface's live queries", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it.each([
    taskCreatedEvent.type,
    taskChangedEvent.type,
    taskDoneEvent.type,
    taskUndoneEvent.type,
    taskDeletedEvent.type,
    taskShownEvent.type,
  ])("%s makes the views and that task out of date", (type) => {
    const queriesOf = tasksSurface.liveQueries?.[type];
    expect(queriesOf?.({ ...base, type, taskId: TASK_ID })).toEqual([
      tasksQueryKey("mine"),
      tasksQueryKey("all"),
      tasksQueryKey("completed"),
      taskQueryKey(TASK_ID),
    ]);
    expect(taskQueryKey(TASK_ID)).toEqual(["tasks", TASK_ID]);
    expect(tasksQueryKey("mine")).toEqual(["tasks", "mine"]);
  });

  it("refetches the views alone for an event it can't read", () => {
    const queriesOf = tasksSurface.liveQueries?.[taskChangedEvent.type];
    expect(queriesOf?.({ ...base, type: taskChangedEvent.type, taskId: "not-an-id" })).toEqual([
      tasksQueryKey("mine"),
      tasksQueryKey("all"),
      tasksQueryKey("completed"),
    ]);
  });
});
