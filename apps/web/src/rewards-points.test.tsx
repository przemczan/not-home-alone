import {
  pointsChangedEvent,
  problemTypes,
  taskStatusChangedEvent,
  type Member,
  type Permission,
  type PointsEntry,
  type Task,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pointsHistoryQueryKey, pointsQueryKey, pointsTotalsQueryKey } from "./api/rewards.ts";
import { taskQueryKey, tasksQueryKey } from "./api/tasks.ts";
import { surfaces } from "./surfaces.ts";
import { rewardsSurface } from "./surfaces/rewards/rewards-surface.tsx";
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
const ENTRY_ONE = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const ENTRY_TWO = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const ENTRY_OLD = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";
const AT = "2026-12-12T10:00:00.000Z";

const member = (
  id: string,
  displayName: string,
  role: Member["role"],
  state: Member["state"] = "active",
): Member => ({
  id,
  username: state === "removed" ? `removed:${id}` : displayName.toLowerCase(),
  displayName,
  role,
  isAdmin: role === "parent",
  state,
  colour: "green",
  avatarUrl: null,
  birthday: null,
});

const members: readonly Member[] = [
  member(ANNA, "Anna", "parent"),
  member(BEN, "Ben", "child"),
  member(CLEO, "Cleo", "parent", "removed"),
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
  points: 10,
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

/** Ben marked it done, and it waits for a Parent. */
const waiting = (overrides: Partial<Task> = {}) =>
  task({
    status: "waiting-for-approval",
    doneBy: BEN,
    doneAt: AT,
    pointsMemberId: BEN,
    ...overrides,
  });

const entry = (overrides: Partial<PointsEntry> = {}): PointsEntry => ({
  id: ENTRY_ONE,
  memberId: BEN,
  kind: "task-approved",
  amount: 10,
  taskId: TASK_ID,
  taskTitle: "Feed the cat",
  byMemberId: ANNA,
  createdAt: AT,
  ...overrides,
});

/** A change by hand, which names no task. */
const byHand = (overrides: Partial<PointsEntry> = {}): PointsEntry => ({
  id: ENTRY_OLD,
  memberId: BEN,
  kind: "by-hand",
  amount: 5,
  reason: "Helped a neighbour",
  byMemberId: CLEO,
  createdAt: AT,
  ...overrides,
});

const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

/** Tasks with the member's permission, and Rewards, which requires it, on unless told otherwise. */
function platform(
  permission: Permission = "edit",
  signedIn: Parameters<typeof signedInAs>[0] = {},
  rewardsOn = true,
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(signedIn),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "tasks", on: true, requires: [], permission },
        { key: "rewards", on: rewardsOn, requires: ["tasks"], permission },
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

describe("a task waiting for approval", () => {
  it("shows Waiting for approval on its card, and a Parent filters All by it", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/tasks": () => ({
        tasks: [waiting(), task({ id: OTHER_TASK_ID, title: "Rake the leaves", points: 0 })],
        nextCursor: null,
      }),
    });
    const { user } = renderApp("/tasks", surfaces);

    const mine = await screen.findByRole("list", { name: "My tasks" });
    const [cat, leaves] = within(mine)
      .getAllByRole("listitem")
      .map((card) => within(card));
    expect(cat!.getByText("Waiting for approval")).toBeVisible();
    expect(cat!.getByText("10 points")).toBeVisible();
    expect(leaves!.queryByText("Waiting for approval")).toBeNull();
    // My tasks has no filter: it is a Parent's on All alone.
    expect(screen.queryByRole("radiogroup", { name: "Show" })).toBeNull();

    await user.click(screen.getByRole("tab", { name: "All" }));
    const filter = await screen.findByRole("radiogroup", { name: "Show" });
    await user.click(within(filter).getByRole("radio", { name: "Waiting for approval" }));
    const all = screen.getByRole("list", { name: "All" });
    expect(within(all).getAllByRole("listitem")).toHaveLength(1);
    expect(within(all).getByRole("link", { name: /^Feed the cat/ })).toBeVisible();
  });

  it("gives a Child no filter on All", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/tasks": () => ({ tasks: [waiting()], nextCursor: null }),
    });
    const { user } = renderApp("/tasks", surfaces);

    await user.click(await screen.findByRole("tab", { name: "All" }));
    expect(await screen.findByRole("list", { name: "All" })).toBeVisible();
    expect(screen.queryByRole("radiogroup", { name: "Show" })).toBeNull();
  });

  it("shows the Child who marked it done the badge and Undo, without Approve or Send back", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting(),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cat" })).toBeVisible();
    expect(screen.getByText("Waiting for approval")).toBeVisible();
    expect(await screen.findByText("Done by Ben, waiting for a Parent's approval")).toBeVisible();
    expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Send back" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("lets a Parent approve it", async () => {
    let shown = waiting();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`POST /api/v1/tasks/${TASK_ID}/approve`]: () => {
        shown = { ...shown, status: "done", pointsAdded: 10, approvedBy: ANNA, approvedAt: AT };
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByText("Approved by Anna")).toBeVisible();
    expect(screen.getByText("Done by Ben")).toBeVisible();
    expect(screen.queryByText("Waiting for approval")).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      `/api/v1/tasks/${TASK_ID}/approve`,
    ]);
  });

  it("sends it back with the reason the Parent gives, which is required", async () => {
    let shown = waiting();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`POST /api/v1/tasks/${TASK_ID}/send-back`]: () => {
        shown = task({ sentBack: { by: ANNA, at: AT, reason: "The bowl is still dirty" } });
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Send back" }));
    const dialog = await screen.findByRole("dialog", { name: "Send this task back?" });
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    expect(within(dialog).getByRole("textbox", { name: "Reason" })).toHaveAccessibleDescription(
      "Say why the task goes back.",
    );
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(
      within(dialog).getByRole("textbox", { name: "Reason" }),
      "  The bowl is still dirty ",
    );
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      reason: "The bowl is still dirty",
    });
    expect(await screen.findByText("Anna sent this task back")).toBeVisible();
    expect(screen.getByText("The bowl is still dirty")).toBeVisible();
  });

  it("says when the task changed in the meantime", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting(),
      [`POST /api/v1/tasks/${TASK_ID}/approve`]: () => problem(problemTypes.taskStateChanged, 409),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The task changed in the meantime, so this wasn't done. It now shows as it is.",
    );
  });

  it("says when only a Parent may do it", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => waiting(),
      [`DELETE /api/v1/tasks/${TASK_ID}/done`]: () => problem(problemTypes.forbidden, 403),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only a Parent can do that.");
  });
});

describe("a task sent back or done", () => {
  it("shows the Child why a Parent sent it back while it is open", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({ sentBack: { by: ANNA, at: AT, reason: "Fill the water bowl too" } }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Anna sent this task back")).toBeVisible();
    expect(screen.getByText("Fill the water bowl too")).toBeVisible();
    expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
  });

  it("offers a Child no Undo once the task's points were added", async () => {
    stubApi({
      ...platform("view", asBen),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({
          status: "done",
          doneBy: BEN,
          doneAt: AT,
          pointsAdded: 10,
          approvedBy: ANNA,
          approvedAt: AT,
        }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByText("Approved by Anna")).toBeVisible();
    expect(screen.getByText("10 points")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});

describe("the points field", () => {
  it("lets a Parent give a new task points", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () => Response.json(task({ points: 15 }), { status: 201 }),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ points: 15 }),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Feed the cat");
    const points = screen.getByRole("spinbutton", { name: "Points" });
    expect(points).toHaveValue(0);
    await user.clear(points);
    await user.type(points, "150");
    await user.click(screen.getByRole("button", { name: "Make the task" }));
    expect(points).toHaveAccessibleDescription("Enter a whole number from 0 to 100.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.clear(points);
    await user.type(points, "15");
    await user.click(screen.getByRole("button", { name: "Make the task" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ points: 15 });
  });

  it("is hidden for a private task, and its points aren't sent", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "POST /api/v1/tasks": () =>
        Response.json(task({ private: true, assigneeId: ANNA, points: 0 }), { status: 201 }),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Diary");
    await user.click(screen.getByRole("switch", { name: "Private" }));
    expect(screen.queryByRole("spinbutton", { name: "Points" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Make the task" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).not.toHaveProperty("points");
  });

  it("is hidden from a Child, even with edit", async () => {
    stubApi(platform("edit", asBen));
    renderApp("/tasks/new", surfaces);

    expect(await screen.findByRole("textbox", { name: "Title" })).toBeVisible();
    expect(screen.queryByRole("spinbutton", { name: "Points" })).toBeNull();
  });

  it("sends a changed task's points alone", async () => {
    let shown = task();
    const calls = stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => shown,
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => {
        shown = task({ points: 20 });
        return shown;
      },
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const points = screen.getByRole("spinbutton", { name: "Points" });
    await user.clear(points);
    await user.type(points, "20");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("20 points")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ points: 20 });
  });
});

describe("the points page", () => {
  it("is linked from the tasks screen", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    renderApp("/tasks", surfaces);
    expect(await screen.findByRole("link", { name: "Points" })).toHaveAttribute(
      "href",
      "/rewards/points",
    );
  });

  it("shows a Child their own total and history, older entries on Show older", async () => {
    const calls = stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": () => ({
        totals: [{ memberId: BEN, displayName: "Ben", points: 1234 }],
      }),
      [`GET /api/v1/rewards/points/${BEN}/history`]: (call) =>
        call.query.get("cursor") === "page-2"
          ? {
              entries: [byHand()],
              nextCursor: null,
            }
          : {
              entries: [entry({ id: ENTRY_TWO, kind: "approval-undone", amount: -10 }), entry()],
              nextCursor: "page-2",
            },
    });
    const { user } = renderApp("/rewards/points", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Points" })).toBeVisible();
    const totals = await screen.findByRole("list", { name: "Totals" });
    expect(within(totals).getByText("Ben")).toBeVisible();
    expect(within(totals).getByText("1,234 points")).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Whose history" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add or take away points" })).toBeNull();

    const history = await screen.findByRole("list", { name: "History" });
    const [undone, approved] = within(history)
      .getAllByRole("listitem")
      .map((row) => within(row));
    expect(undone!.getByText("Approval undone")).toBeVisible();
    expect(undone!.getByText("-10 points")).toBeVisible();
    expect(approved!.getByText("Task approved")).toBeVisible();
    expect(approved!.getByText("+10 points")).toBeVisible();
    expect(approved!.getByText("Feed the cat")).toBeVisible();
    expect(await approved!.findByText(/^Anna, Dec 12, 2026/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(await within(history).findByText("Changed by hand")).toBeVisible();
    expect(within(history).getByText("Helped a neighbour")).toBeVisible();
    expect(within(history).getByText("+5 points")).toBeVisible();
    expect(within(history).getByText(/^Cleo \(removed\), /)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
    expect(
      calls
        .filter((call) => call.path.endsWith("/history"))
        .map((call) => `${call.path}?${call.query.toString()}`),
    ).toEqual([
      `/api/v1/rewards/points/${BEN}/history?`,
      `/api/v1/rewards/points/${BEN}/history?cursor=page-2`,
    ]);
  });

  it("says when there are no points yet", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": () => ({
        totals: [{ memberId: BEN, displayName: "Ben", points: 0 }],
      }),
      [`GET /api/v1/rewards/points/${BEN}/history`]: () => ({ entries: [], nextCursor: null }),
    });
    renderApp("/rewards/points", surfaces);

    expect(await screen.findByText("0 points")).toBeVisible();
    expect(await screen.findByText("No points yet.")).toBeVisible();
  });

  it("shows a Parent everyone's totals and the history they choose, and adds points by hand", async () => {
    let benTotal = 10;
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": () => ({
        totals: [
          { memberId: ANNA, displayName: "Anna", points: 0 },
          { memberId: BEN, displayName: "Ben", points: benTotal },
        ],
      }),
      [`GET /api/v1/rewards/points/${ANNA}/history`]: () => ({ entries: [], nextCursor: null }),
      [`GET /api/v1/rewards/points/${BEN}/history`]: () => ({
        entries: [entry()],
        nextCursor: null,
      }),
      [`POST /api/v1/rewards/points/${BEN}/adjustments`]: () => {
        benTotal = 7;
        return Response.json(
          byHand({ amount: -3, reason: "Left the bike out", byMemberId: ANNA }),
          { status: 201 },
        );
      },
    });
    const { user } = renderApp("/rewards/points", surfaces);

    const totals = await screen.findByRole("list", { name: "Totals" });
    expect(within(totals).getAllByRole("listitem")).toHaveLength(2);
    expect(within(totals).getByText("10 points")).toBeVisible();
    expect(await screen.findByText("No points yet.")).toBeVisible();

    await user.selectOptions(screen.getByRole("combobox", { name: "Whose history" }), "Ben");
    expect(await screen.findByText("Task approved")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Add or take away points" }));
    const dialog = await screen.findByRole("dialog", { name: "Add or take away points" });
    expect(dialog).toHaveAccessibleDescription("For Ben. A number below 0 takes points away.");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByRole("spinbutton", { name: "Points" })).toHaveAccessibleDescription(
      "Enter a whole number from −1,000 to 1,000, not 0.",
    );
    expect(within(dialog).getByRole("textbox", { name: "Reason" })).toHaveAccessibleDescription(
      "Say why the points change.",
    );
    await user.type(within(dialog).getByRole("spinbutton", { name: "Points" }), "-3");
    await user.type(within(dialog).getByRole("textbox", { name: "Reason" }), "Left the bike out");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      amount: -3,
      reason: "Left the bike out",
    });
    expect(await within(totals).findByText("7 points")).toBeVisible();
  });
});

describe("the live queries of approval and points", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it("refetches the views and the task on task-status-changed", () => {
    const queriesOf = tasksSurface.liveQueries?.[taskStatusChangedEvent.type];
    expect(queriesOf?.({ ...base, type: taskStatusChangedEvent.type, taskId: TASK_ID })).toEqual([
      tasksQueryKey("mine"),
      tasksQueryKey("all"),
      tasksQueryKey("completed"),
      taskQueryKey(TASK_ID),
    ]);
  });

  it("refetches the totals and the member's history on points-changed", () => {
    const queriesOf = rewardsSurface.liveQueries?.[pointsChangedEvent.type];
    expect(queriesOf?.({ ...base, type: pointsChangedEvent.type, memberId: BEN })).toEqual([
      pointsTotalsQueryKey,
      pointsHistoryQueryKey(BEN),
    ]);
    expect(queriesOf?.({ ...base, type: pointsChangedEvent.type, memberId: "nobody" })).toEqual([
      pointsQueryKey,
    ]);
    expect(pointsHistoryQueryKey(BEN)).toEqual(["rewards", "points", "history", BEN]);
  });
});

describe("tasks while Rewards is off", () => {
  it("show no points on the cards, and no links to the points or the rewards", async () => {
    stubApi({
      ...platform("edit", {}, false),
      "GET /api/v1/tasks": () => ({ tasks: [waiting()], nextCursor: null }),
    });
    renderApp("/tasks", surfaces);

    const mine = await screen.findByRole("list", { name: "My tasks" });
    expect(within(mine).getByText("Waiting for approval")).toBeVisible();
    expect(within(mine).queryByText("10 points")).toBeNull();
    expect(screen.queryByRole("link", { name: "Points" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Rewards" })).toBeNull();
  });

  it("show no points on a task's screen, and no points field when editing it", async () => {
    const calls = stubApi({
      ...platform("edit", {}, false),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task(),
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => task({ title: "Feed the dog" }),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Feed the cat" })).toBeVisible();
    expect(screen.queryByText("10 points")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.queryByRole("spinbutton", { name: "Points" })).toBeNull();
    const title = screen.getByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "Feed the dog");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ title: "Feed the dog" });
  });

  it("show no points field on a new task, and send no points", async () => {
    const calls = stubApi({
      ...platform("edit", {}, false),
      "POST /api/v1/tasks": () => Response.json(task({ points: 0 }), { status: 201 }),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task({ points: 0 }),
    });
    const { user } = renderApp("/tasks/new", surfaces);

    await user.type(await screen.findByRole("textbox", { name: "Title" }), "Feed the cat");
    expect(screen.queryByRole("spinbutton", { name: "Points" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Make the task" }));
    await waitFor(() => {
      expect(calls.some((call) => call.method === "POST")).toBe(true);
    });
    expect(calls.find((call) => call.method === "POST")?.body).not.toHaveProperty("points");
  });

  it("offer a Child Undo on their task done at once, as it added no points", async () => {
    stubApi({
      ...platform("view", asBen, false),
      [`GET /api/v1/tasks/${TASK_ID}`]: () =>
        task({ status: "done", doneBy: BEN, doneAt: AT, pointsMemberId: BEN }),
    });
    renderApp(`/tasks/${TASK_ID}`, surfaces);

    expect(await screen.findByRole("button", { name: "Undo" })).toBeVisible();
    expect(screen.queryByText("10 points")).toBeNull();
  });

  it("say why points can't be saved when Rewards went off meanwhile", async () => {
    stubApi({
      ...platform("edit"),
      [`GET /api/v1/tasks/${TASK_ID}`]: () => task(),
      [`PATCH /api/v1/tasks/${TASK_ID}`]: () => problem(problemTypes.pointsNeedRewards, 409),
    });
    const { user } = renderApp(`/tasks/${TASK_ID}`, surfaces);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const points = screen.getByRole("spinbutton", { name: "Points" });
    await user.clear(points);
    await user.type(points, "20");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Points need Rewards, which is switched off. Set the points to 0."),
    ).toBeVisible();
  });
});

describe("the points page's old address", () => {
  it("leads to the new one, keeping its search", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": () => ({
        totals: [{ memberId: BEN, displayName: "Ben", points: 0 }],
      }),
      [`GET /api/v1/rewards/points/${BEN}/history`]: () => ({ entries: [], nextCursor: null }),
    });
    const { router } = renderApp("/tasks/points?from=bookmark", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Points" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/rewards/points");
    expect(router.state.location.search).toEqual({ from: "bookmark" });
  });
});
