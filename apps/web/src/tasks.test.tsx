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
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { taskQueryKey, tasksQueryKey } from "./api/tasks.ts";
import { surfaces } from "./surfaces.ts";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

beforeEach(() => {
  // Tuesday 15 December 2026, 10:00 in Warsaw, the family's zone: the list groups by this day.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A screen 768px wide or more, where a form opens as a dialog rather than a sheet. */
function showWide() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === "(min-width: 768px)" }),
  );
}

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
    customColour: null,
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
    customColour: null,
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
    customColour: null,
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
  rewardsOn = true,
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(member),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "tasks", on: true, requires: [], permission },
        { key: "rewards", on: rewardsOn, requires: ["tasks"], permission },
      ],
    }),
    "GET /api/v1/members": () => ({ members }),
    // The list, which a new task's form opens over; a test that looks at it gives its own.
    "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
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
    const tabs = within(await screen.findByRole("tablist", { name: "Which tasks" }));
    expect(tabs.getByRole("tab", { name: "My tasks" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("link", { name: /^Feed the cat/ })).toHaveAttribute(
      "href",
      `/tasks/${TASK_ID}`,
    );

    await user.click(tabs.getByRole("tab", { name: "All" }));
    const all = await screen.findByRole("list", { name: "No due date" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(2);
    expect(within(all).getByRole("link", { name: /^Rake the leaves/ })).toBeVisible();

    await user.click(tabs.getByRole("tab", { name: "Completed" }));
    const completed = await screen.findByRole("list", { name: "Done" });
    expect(within(completed).getByRole("link", { name: /^Homework/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(await within(completed).findByRole("link", { name: /^Old chore/ })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(
      calls.filter((call) => call.path === "/api/v1/tasks").map((call) => call.query.toString()),
    ).toEqual(["view=mine", "view=all", "view=completed", "view=completed&cursor=page-2"]);
  });

  it("groups the open tasks by when they are due, an empty group left out", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () => ({
        tasks: [
          task({ title: "Return the books", dueDate: "2026-12-14" }),
          task({ id: OTHER_TASK_ID, title: "Rake the leaves", dueDate: null }),
          task({ id: OLD_TASK_ID, title: "Tidy up", dueDate: "2026-12-17", dueTime: "10:00" }),
          task({ id: DONE_TASK_ID, title: "Diary", dueDate: "2026-12-14", dueTime: "08:00" }),
        ],
        nextCursor: null,
      }),
    });
    renderApp("/tasks", surfaces);

    await screen.findByRole("list", { name: "Overdue" });
    const groups = within(screen.getByRole("tabpanel"))
      .getAllByRole("list")
      .map((list) => list.getAttribute("aria-label"));
    expect(groups).toEqual(["Overdue", "Coming up", "No due date"]);
    const overdue = within(screen.getByRole("list", { name: "Overdue" }));
    expect(overdue.getAllByRole("link").map((link) => link.textContent)).toEqual([
      expect.stringMatching(/^Return the books/),
      expect.stringMatching(/^Diary/),
    ]);
    // The due date shows in its column, and on a phone in the line under the title.
    expect(overdue.getAllByText("Mon, Dec 14")).toHaveLength(2);
    expect(overdue.getAllByText("Mon, Dec 14")[0]).toHaveClass("text-destructive-text");
    const comingUp = within(screen.getByRole("list", { name: "Coming up" }));
    expect(comingUp.getAllByText(/^Thu, Dec 17, 10:00\sAM$/)).toHaveLength(2);
    const noDate = within(screen.getByRole("list", { name: "No due date" }));
    expect(noDate.getByText("No due date")).toBeVisible();
  });

  it("shows today's tasks under Today", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () => ({
        tasks: [task({ dueDate: "2026-12-15", dueTime: "18:00" })],
        nextCursor: null,
      }),
    });
    renderApp("/tasks", surfaces);

    const today = within(await screen.findByRole("list", { name: "Today" }));
    expect(today.getAllByText(/^Today, 6:00\sPM$/)).toHaveLength(2);
  });

  it("shows each row's category, High, assignee, steps and privacy", async () => {
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () => ({
        tasks: [
          task({ priority: "high", assigneeId: BEN, checklist: steps }),
          task({
            id: OTHER_TASK_ID,
            title: "Rake the leaves",
            category: "outdoor",
            priority: "low",
            assigneeId: null,
          }),
          task({ id: OLD_TASK_ID, title: "Tidy up", category: "cleaning", assigneeId: CLEO }),
          task({ id: DONE_TASK_ID, title: "Diary", private: true, assigneeId: ANNA }),
        ],
        nextCursor: null,
      }),
    });
    renderApp("/tasks", surfaces);

    const rows = within(await screen.findByRole("list", { name: "No due date" })).getAllByRole(
      "listitem",
    );
    const [cat, leaves, tidy, diary] = rows.map((row) => within(row));
    expect(cat!.getByText("Pet care")).toBeVisible();
    expect(cat!.getByText("High")).toBeVisible();
    expect(await cat!.findByText("Ben")).toBeVisible();
    expect(cat!.getByRole("img", { name: "Ben", hidden: true })).toBeInTheDocument();
    expect(cat!.getByText("1 of 2 steps")).toBeVisible();
    expect(cat!.queryByText("Private")).toBeNull();
    expect(leaves!.getByText("Anyone")).toBeVisible();
    expect(leaves!.getByText("Outdoor")).toBeVisible();
    // Low and Medium say nothing.
    expect(leaves!.queryByText("Low")).toBeNull();
    expect(leaves!.queryByText(/steps$/)).toBeNull();
    expect(tidy!.getByText("Cleo (removed)")).toBeVisible();
    expect(diary!.getByText("Private")).toBeInTheDocument();
  });

  it("says when a view is empty", async () => {
    stubApi({ ...platform(), "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }) });
    const { user } = renderApp("/tasks", surfaces);

    expect(await screen.findByText("Nothing to do")).toBeVisible();
    expect(screen.getByText("Tasks given to you show here.")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "All" }));
    expect(await screen.findByText("No open tasks")).toBeVisible();
    expect(screen.getByText("A new task shows here until it's done.")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Completed" }));
    expect(await screen.findByText("Nothing done yet")).toBeVisible();
  });

  it("says when the tasks couldn't be loaded, and tries again", async () => {
    let failing = true;
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () =>
        failing
          ? problem("/problems/internal", 500)
          : { tasks: [task({ assigneeId: ANNA })], nextCursor: null },
    });
    const { user } = renderApp("/tasks", surfaces);

    expect(await screen.findByText("The tasks couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /^Feed the cat/ })).toBeVisible();
  });

  it("offers New task to a member with edit alone, and never links to points or rewards", async () => {
    stubApi(platform("edit"));
    renderApp("/tasks", surfaces);
    const links = await screen.findAllByRole("link", { name: "New task" });
    expect(links[0]).toHaveAttribute("href", "/tasks/new");
    const main = within(screen.getByRole("main"));
    expect(main.queryByRole("link", { name: "Points" })).toBeNull();
    expect(main.queryByRole("link", { name: "Rewards" })).toBeNull();
  });

  it("hides New task from a member who may only view", async () => {
    stubApi(platform("view", asBen));
    renderApp("/tasks", surfaces);
    expect(await screen.findByText("Tasks given to you show here.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "New task" })).toBeNull();
  });

  it.each([
    ["a Parent", {}],
    ["a Child", asBen],
  ] as const)(
    "shows %s each row's points while Rewards is on, and none while off",
    async (_, who) => {
      const routes = (rewardsOn: boolean) => ({
        ...platform("edit", who, rewardsOn),
        "GET /api/v1/tasks": () => ({ tasks: [task({ points: 15 })], nextCursor: null }),
      });
      stubApi(routes(true));
      renderApp("/tasks", surfaces);
      const row = within(await screen.findByRole("list", { name: "No due date" }));
      expect(await row.findByText("15 points")).toBeInTheDocument();
      cleanup();

      stubApi(routes(false));
      renderApp("/tasks", surfaces);
      const off = within(await screen.findByRole("list", { name: "No due date" }));
      expect(off.getByText("Pet care")).toBeVisible();
      expect(off.queryByText("15 points")).toBeNull();
      expect(screen.queryByRole("link", { name: "Rewards" })).toBeNull();
    },
  );
});

/** Ben marked it done, for 10 points, and it waits for a Parent. */
const waiting = (overrides: Partial<Task> = {}): Task =>
  task({
    points: 10,
    status: "waiting-for-approval",
    doneBy: BEN,
    doneAt: AT,
    pointsMemberId: BEN,
    ...overrides,
  });

/** Opens the task's ⋯ menu. */
async function openMenu(user: ReturnType<typeof renderApp>["user"]) {
  await user.click(await screen.findByRole("button", { name: "More for this task" }));
}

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
    expect(screen.queryByRole("button", { name: "More for this task" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Wash the bowl" })).toBeChecked();
    expect(screen.getByText("1 of 2 steps")).toBeVisible();

    await user.click(screen.getByRole("checkbox", { name: "Fill the bowl" }));
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Fill the bowl" })).toBeChecked();
    });
    expect(screen.getByText("2 of 2 steps")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Mark done" }));
    expect(await screen.findByText("Feed the cat done.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(await screen.findByText("Done by Ben")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    await openMenu(user);
    expect(screen.getByRole("menuitem", { name: "Undo done" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.path)).toEqual([
      `/api/v1/tasks/${TASK_ID}/checklist/${STEP_TWO}/ticked`,
      `/api/v1/tasks/${TASK_ID}/done`,
    ]);
  });

  it("shows a Child with view another's task without Mark done, and with steps they can't tick", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ assigneeId: ANNA, checklist: steps }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("checkbox", { name: "Fill the bowl" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Wash the bowl" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More for this task" })).toBeNull();
  });

  it("offers Undo done to a Child only on a task they marked done", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ status: "done", doneBy: ANNA, doneAt: AT }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Done by Anna")).toBeVisible();
    expect(screen.queryByRole("button", { name: "More for this task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  });

  it("lets a Parent undo anyone's done task from the menu", async () => {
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

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Undo done" }));
    expect(await screen.findByRole("button", { name: "Mark done" })).toBeVisible();
  });

  it("toasts a task marked done, and opens it again on the toast's Undo", async () => {
    let shown = task({ assigneeId: ANNA });
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PUT /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = { ...shown, status: "done", doneBy: ANNA, doneAt: AT };
        return { ...shown, nextTaskId: null };
      },
      [`DELETE /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = task({ assigneeId: ANNA });
        return { ...shown, nextTask: "none" };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Mark done" }));
    expect(await screen.findByText("Feed the cat done.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(await screen.findByRole("button", { name: "Mark done" })).toBeVisible();
    expect(calls.filter((call) => call.path.endsWith("/done")).map((call) => call.method)).toEqual([
      "PUT",
      "DELETE",
    ]);
  });

  it("says a Child's task with points waits for a Parent once marked done", async () => {
    let shown = task({ points: 10 });
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PUT /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = waiting();
        return { ...shown, nextTaskId: null };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Mark done" }));
    expect(
      await screen.findByText("Feed the cat marked done. It waits for a Parent's approval."),
    ).toBeVisible();
    expect(
      await screen.findByRole("heading", { level: 2, name: "Waiting for a Parent's approval" }),
    ).toBeVisible();
  });

  it("deletes the task from the menu once confirmed, and goes back to the tasks", async () => {
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task(),
      [`DELETE /api/v1/tasks/${TASK_ID}`]: () => new Response(null, { status: 204 }),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    const { user, router } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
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

  it("lets the owner of a private task share it from the menu", async () => {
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
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Share with the family" }));
    await waitFor(() => {
      expect(screen.queryByText("Private")).toBeNull();
    });
    await openMenu(user);
    expect(screen.queryByRole("menuitem", { name: "Share with the family" })).toBeNull();
    expect(calls.some((call) => call.method === "PUT")).toBe(true);
  });

  it("shows Details with the task's facts, and its points while Rewards is on", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({ description: "Half a scoop", priority: "high", points: 10 }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    const details = within(await screen.findByRole("region", { name: "Details" }));
    expect(details.getByText("Half a scoop")).toBeVisible();
    expect(await details.findByText("Ben")).toBeVisible();
    expect(details.getByText("No due date")).toBeVisible();
    expect(details.getByText("Pet care")).toBeVisible();
    expect(details.getByText("High")).toBeVisible();
    expect(details.getByText("10 points")).toBeVisible();
    expect(await details.findByText("Made by Anna, Dec 12, 2026")).toBeVisible();
  });

  it("names the connection that made the task, never a member", async () => {
    const id = "7d0f3c52-5b0e-4c55-9a3e-1f6f0a2b8c11";
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({ ownerId: id, addedThrough: { id, name: "Home Assistant", memberId: null } }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Made by Home Assistant, Dec 12, 2026")).toBeVisible();
  });

  it("says an assistant added it in place of Made by", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({ addedThrough: { id: "c2", name: "Claude", memberId: ANNA } }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Added by Anna through Claude")).toBeVisible();
    expect(screen.queryByText(/^Made by/)).toBeNull();
  });

  it("says when the task no longer exists", async () => {
    stubApi(platform());
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("alert")).toHaveTextContent("This task no longer exists.");
  });
});

describe("a task waiting for approval", () => {
  it("leads a Parent's page with the Approval card, then Details, Checklist and Comments", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting({ checklist: steps }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Waiting for your approval" }),
    ).toBeVisible();
    expect(
      await screen.findByText("Ben marked it done 3 days ago. Approving adds 10 points."),
    ).toBeVisible();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["Waiting for your approval", "Details", "Checklist", "Comments"]);
    expect(screen.getByText("Waiting for approval")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  });

  it("approves it, toasts the points added, and takes them back on Undo", async () => {
    let shown = waiting();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`POST /api/v1/tasks/${TASK_ID}/approve`]: () => {
        shown = { ...shown, status: "done", pointsAdded: 10, approvedBy: ANNA, approvedAt: AT };
        return shown;
      },
      [`DELETE /api/v1/tasks/${TASK_ID}/done`]: () => {
        shown = task({ points: 10 });
        return { ...shown, nextTask: "none" };
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Feed the cat approved. 10 points added to Ben.")).toBeVisible();
    expect(await screen.findByText("Approved by Anna")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Waiting for your approval" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("button", { name: "Mark done" })).toBeVisible();
    expect(
      calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.path}`),
    ).toEqual([`POST /api/v1/tasks/${TASK_ID}/approve`, `DELETE /api/v1/tasks/${TASK_ID}/done`]);
  });

  it("shows a Parent no points anywhere while Rewards is off", async () => {
    let shown = waiting();
    stubApi({
      ...platform("edit", {}, false),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`POST /api/v1/tasks/${TASK_ID}/approve`]: () => {
        shown = { ...shown, status: "done", pointsAdded: 10, approvedBy: ANNA, approvedAt: AT };
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Ben marked it done 3 days ago.")).toBeVisible();
    expect(screen.queryByText(/points?\b/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Send back" }));
    expect(
      await screen.findByRole("dialog", { name: "Send this task back?" }),
    ).toHaveAccessibleDescription(
      "“Feed the cat” is open again, and whoever marked it done sees your reason.",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Feed the cat approved.")).toBeVisible();
    expect(screen.queryByText(/points?\b/)).toBeNull();
  });

  it("shows the Child who marked it done Undo in the card, without Approve or Send back", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting(),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Waiting for a Parent's approval" }),
    ).toBeVisible();
    expect(
      await screen.findByText("Ben marked it done 3 days ago. Approving adds 10 points."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send back" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
    // Undo is in the card, so the menu has nothing left to hold.
    expect(screen.queryByRole("button", { name: "More for this task" })).toBeNull();
  });

  it("sends it back in a form-width dialog from 768px, and says so", async () => {
    showWide();
    let shown = waiting();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`POST /api/v1/tasks/${TASK_ID}/send-back`]: () => {
        shown = task({ points: 10, sentBack: { by: ANNA, at: AT, reason: "The bowl is dirty" } });
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Send back" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this task back?" });
    expect(dialog.classList).toContain("w-form");
    expect(dialog).toHaveAccessibleDescription(
      "“Feed the cat” is open again, and whoever marked it done sees your reason. No points are added.",
    );
    await user.type(within(dialog).getByRole("textbox", { name: "Reason" }), "The bowl is dirty");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));

    expect(await screen.findByText("Feed the cat sent back.")).toBeVisible();
    expect(await screen.findByText("Anna sent this task back")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Waiting for your approval" })).toBeNull();
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      reason: "The bowl is dirty",
    });
  });

  it("sends it back in a bottom sheet under 768px", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting(),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Send back" }));
    const sheet = await screen.findByRole("dialog", { name: "Send this task back?" });
    expect(sheet.classList).not.toContain("w-form");
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
    const actions = within(sheet).getAllByRole("button").slice(-2);
    expect(actions.map((button) => button.textContent)).toEqual(["Cancel", "Send back"]);
  });
});

describe("the task form", () => {
  it("makes a task with a checklist, then goes back to the list", async () => {
    let made = false;
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () => {
        made = true;
        return Response.json(task({ title: "Bake a cake" }), { status: 201 });
      },
      "GET /api/v1/tasks": () => ({
        tasks: made ? [task({ title: "Bake a cake" })] : [],
        nextCursor: null,
      }),
    });
    const { user, router } = renderApp("/tasks/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New task" });
    const form = within(dialog);
    await user.type(form.getByRole("textbox", { name: "Title" }), "  Bake a cake ");
    await user.type(form.getByRole("textbox", { name: /^Description/ }), "For Sunday");
    await user.selectOptions(form.getByRole("combobox", { name: "Category" }), "Cooking");
    await user.click(
      within(form.getByRole("radiogroup", { name: "Priority" })).getByRole("radio", {
        name: "High",
      }),
    );
    expect(await form.findByRole("option", { name: "Ben" })).toBeInTheDocument();
    await user.selectOptions(form.getByRole("combobox", { name: "Given to" }), "Ben");
    const time = form.getByLabelText(/^Due time/);
    expect(time).toBeDisabled();
    await user.type(form.getByLabelText("Due date"), "2026-12-20");
    expect(time).toBeEnabled();
    await user.type(time, "16:00");

    await user.click(form.getByRole("button", { name: "Add a step" }));
    await user.type(form.getByRole("textbox", { name: "Step 1" }), "Buy flour");
    await user.click(form.getByRole("button", { name: "Add a step" }));
    await user.type(form.getByRole("textbox", { name: "Step 2" }), "Bake");
    await user.click(form.getByRole("button", { name: "Add a step" }));
    await user.click(form.getByRole("button", { name: "Remove step 3" }));
    await user.click(form.getByRole("button", { name: "Make the task" }));

    expect(await screen.findByText("Bake a cake added.")).toBeVisible();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/tasks");
    });
    expect(screen.queryByRole("dialog", { name: "New task" })).toBeNull();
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

  it("says the title is missing rather than sending the task", async () => {
    const calls = stubApi(platform("edit"));
    const { user } = renderApp("/tasks/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New task" });
    await user.click(within(dialog).getByRole("button", { name: "Make the task" }));
    const title = within(dialog).getByRole("textbox", { name: "Title" });
    expect(title).toHaveAccessibleDescription("Give the task a title.");
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(title).not.toBeRequired();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(title, "Walk the dog");
    expect(title).not.toHaveAccessibleDescription("Give the task a title.");
  });

  it("is a form-width dialog from 768px, in groups, with Cancel before Make the task", async () => {
    showWide();
    stubApi(platform("edit"));
    renderApp("/tasks/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New task" });
    expect(dialog.classList).toContain("w-form");
    expect(document.body.querySelector("[data-vaul-drawer]")).toBeNull();
    const form = within(dialog);
    expect(form.getByRole("textbox", { name: "Title" })).toHaveFocus();
    const what = within(form.getByRole("group", { name: "What" }));
    expect(what.getByRole("combobox", { name: "Category" })).toBeVisible();
    expect(what.getByRole("radiogroup", { name: "Priority" })).toBeVisible();
    expect(what.getByRole("group", { name: /^Steps/ })).toBeVisible();
    const whoWhen = within(form.getByRole("group", { name: "Who and when" }));
    expect(whoWhen.getByRole("switch", { name: "Private" })).toBeVisible();
    expect(whoWhen.getByLabelText("Due date")).toBeVisible();
    expect(whoWhen.getByRole("combobox", { name: "Repeat" })).toBeVisible();
    const points = within(form.getByRole("group", { name: "Points" }));
    expect(points.getByRole("spinbutton", { name: "Points" })).toBeVisible();
    expect(points.getByText("points")).toBeVisible();
    const actions = form.getAllByRole("button").slice(-2);
    expect(actions.map((button) => button.textContent)).toEqual(["Cancel", "Make the task"]);
  });

  it("is a bottom sheet under 768px, the due date and time on one row", async () => {
    stubApi(platform("edit"));
    renderApp("/tasks/new", surfaces);

    const sheet = await screen.findByRole("dialog", { name: "New task" });
    expect(sheet.classList).not.toContain("w-form");
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
    const date = within(sheet).getByLabelText("Due date");
    const row = date.closest('[class~="items-start"]');
    expect(row).toContainElement(within(sheet).getByLabelText(/^Due time/));
    expect(row?.className).not.toMatch(/flex-wrap/);
  });

  it("goes back to the list on Cancel", async () => {
    stubApi(platform("edit"));
    const { user, router } = renderApp("/tasks/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New task" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/tasks");
    });
    expect(screen.queryByRole("dialog", { name: "New task" })).toBeNull();
  });

  it("tells a member who may only view that they can't make tasks", async () => {
    stubApi(platform("view", asBen));
    const { user, router } = renderApp("/tasks/new", surfaces);

    const dialog = await screen.findByRole("dialog", { name: "New task" });
    expect(within(dialog).queryByRole("textbox", { name: "Title" })).toBeNull();
    expect(within(dialog).getByRole("alert")).toBeVisible();
    await user.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/tasks");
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

  it("hides the points from a Child, and from a Parent while Rewards is off", async () => {
    stubApi(platform("edit", asBen));
    renderApp("/tasks/new", surfaces);
    const child = await screen.findByRole("dialog", { name: "New task" });
    expect(within(child).queryByRole("group", { name: "Points" })).toBeNull();
    expect(within(child).queryByRole("spinbutton", { name: "Points" })).toBeNull();
    cleanup();

    stubApi(platform("edit", {}, false));
    renderApp("/tasks/new", surfaces);
    const parent = await screen.findByRole("dialog", { name: "New task" });
    expect(await within(parent).findByRole("group", { name: "Who and when" })).toBeVisible();
    expect(within(parent).queryByRole("group", { name: "Points" })).toBeNull();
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
    const dialog = within(await screen.findByRole("dialog", { name: "Edit the task" }));
    expect(dialog.queryByRole("switch", { name: "Private" })).toBeNull();
    const title = dialog.getByRole("textbox", { name: "Title" });
    await user.type(title, "s");
    await user.click(dialog.getByRole("button", { name: "Remove step 1" }));
    const step = dialog.getByRole("textbox", { name: "Step 1" });
    await user.clear(step);
    await user.type(step, "Fill both bowls");
    await user.click(dialog.getByRole("button", { name: "Add a step" }));
    await user.type(dialog.getByRole("textbox", { name: "Step 2" }), "Clean up");
    await user.click(dialog.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved.")).toBeVisible();
    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cats" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Edit the task" })).toBeNull();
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

    const plants = within(await screen.findByRole("list", { name: "Coming up" }));
    const dog = within(screen.getByRole("list", { name: "No due date" }));
    expect(plants.getByText("Every 2 weeks on Mon, Thu until Dec 31, 2026")).toBeVisible();
    expect(dog.getByText("Every day, 5 times")).toBeVisible();

    await user.click(plants.getByRole("link"));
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
    await user.click(screen.getByRole("button", { name: "Save changes" }));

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
    await user.click(screen.getByRole("button", { name: "Save changes" }));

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

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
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

    await user.click(await screen.findByRole("button", { name: "Mark done" }));
    expect(await screen.findByText("Feed the cat done.")).toBeVisible();
    expect(screen.getByText("The next one is on the list. Due Dec 13, 2026.")).toBeVisible();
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

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Undo done" }));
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
