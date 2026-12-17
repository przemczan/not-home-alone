import { taskCreatedEvent, type LiveEvent, type Task } from "@nothomealone/contracts";
import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveUpdatesCallbacks, LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

beforeEach(() => {
  // Tuesday 15 December 2026, 10:00 in Warsaw, the family's zone: the card counts today by it.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const AT = "2026-12-12T10:00:00.000Z";

/** A task id, the `n`th of the tests'. */
const idOf = (n: number) => `3e9c7041-5f6d-4e8f-9021-${String(n).padStart(12, "0")}`;

const task = (overrides: Partial<Task> = {}): Task => ({
  id: idOf(1),
  title: "Feed the cat",
  description: "",
  category: "pet-care",
  priority: "medium",
  assigneeId: ANNA,
  private: false,
  ownerId: ANNA,
  dueDate: "2026-12-15",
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

/** The server's answers Today needs, with Anna signed in and tasks the one module on. */
function platform(member: Parameters<typeof signedInAs>[0] = {}): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(member),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "tasks", on: true, requires: [], permission: "edit" }],
    }),
  };
}

/** The All view answering `tasks`, which the card reads. */
function allTasks(tasks: () => readonly Task[]): ApiRoutes {
  return {
    "GET /api/v1/tasks": (call) => {
      expect(call.query.get("view")).toBe("all");
      return { tasks: tasks(), nextCursor: null };
    },
  };
}

/** A live-updates client the test plays the server through. */
function liveServer() {
  let callbacks: LiveUpdatesCallbacks | undefined;
  const createClient: LiveUpdatesClientFactory = (given) => {
    callbacks = given;
    return { start: () => undefined, stop: () => undefined, subscribe: () => undefined };
  };
  function send(event: LiveEvent): void {
    if (callbacks === undefined) throw new Error("No client was made.");
    const { onEvent } = callbacks;
    act(() => {
      onEvent(event);
    });
  }
  return { createClient, send };
}

/** The card's rows, each a list item, in a list named `label`. */
async function rows(label = "Tasks due today or overdue"): Promise<HTMLElement[]> {
  const list = await screen.findByRole("list", { name: label });
  return within(list).getAllByRole("listitem");
}

describe("the tasks card on Today", () => {
  it("shows loading until the tasks come", async () => {
    stubApi({ ...platform(), "GET /api/v1/tasks": () => new Promise(() => undefined) });
    renderApp("/", [tasksSurface]);

    expect(await screen.findByRole("status", { name: "Loading Your tasks today" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Your tasks today" })).toHaveAttribute(
      "href",
      "/tasks",
    );
  });

  it("says nothing is due when no task of the member's is due today or overdue", async () => {
    stubApi({
      ...platform(),
      ...allTasks(() => [
        task({ id: idOf(1), assigneeId: BEN }),
        task({ id: idOf(2), dueDate: "2026-12-16" }),
        task({ id: idOf(3), dueDate: null }),
        task({ id: idOf(4), status: "waiting-for-approval" }),
      ]),
    });
    renderApp("/", [tasksSurface]);

    expect(await screen.findByText("Nothing due today")).toBeVisible();
    expect(screen.queryByRole("list", { name: "Tasks due today or overdue" })).toBeNull();
  });

  it("says the tasks couldn't be loaded, and shows them once Try again works", async () => {
    let fails = true;
    stubApi({
      ...platform(),
      "GET /api/v1/tasks": () =>
        fails ? problem("/problems/internal", 500) : { tasks: [task()], nextCursor: null },
    });
    const { user } = renderApp("/", [tasksSurface]);

    expect(await screen.findByText("Your tasks today couldn't be loaded.")).toBeVisible();
    fails = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    const [row] = await rows();
    expect(row).toHaveTextContent("Feed the cat");
  });

  it("lists the member's and Anyone's tasks, overdue first, each opening the task", async () => {
    stubApi({
      ...platform(),
      ...allTasks(() => [
        task({ id: idOf(1), title: "Walk the dog", dueTime: "18:00" }),
        task({ id: idOf(2), title: "Water the plants", assigneeId: null }),
        task({ id: idOf(3), title: "Ben's homework", assigneeId: BEN }),
        task({ id: idOf(4), title: "Call the bank", dueDate: "2026-12-14", private: true }),
        task({ id: idOf(5), title: "Book tickets", dueDate: "2026-12-20" }),
      ]),
    });
    renderApp("/", [tasksSurface]);

    const shown = await rows();
    expect(shown.map((row) => row.textContent)).toEqual([
      "Call the bank Private Overdue · Mon, Dec 14 You",
      "Walk the dog Today · 6:00 PM You",
      "Water the plants Today Anyone",
    ]);
    expect(shown.map((row) => within(row).getByRole("link").getAttribute("href"))).toEqual([
      `/tasks/${idOf(4)}`,
      `/tasks/${idOf(1)}`,
      `/tasks/${idOf(2)}`,
    ]);
    expect(screen.queryByRole("link", { name: /more/ })).toBeNull();
  });

  it("lists five, and counts the rest in a link to the tasks", async () => {
    stubApi({
      ...platform(),
      ...allTasks(() =>
        Array.from({ length: 7 }, (_, index) =>
          task({ id: idOf(index + 1), title: `Chore ${index + 1}` }),
        ),
      ),
    });
    renderApp("/", [tasksSurface]);

    expect((await rows()).map((row) => row.textContent)).toEqual(
      [1, 2, 3, 4, 5].map((n) => `Chore ${n} Today You`),
    );
    expect(screen.getByRole("link", { name: "2 more" })).toHaveAttribute("href", "/tasks");
  });

  it("refetches as a task's live event comes", async () => {
    let tasks: readonly Task[] = [];
    stubApi({ ...platform(), ...allTasks(() => tasks) });
    const live = liveServer();
    renderApp("/", [tasksSurface], live.createClient);

    expect(await screen.findByText("Nothing due today")).toBeVisible();
    tasks = [task()];
    live.send({ type: taskCreatedEvent.type, occurredAt: AT, sequence: 4, taskId: idOf(1) });
    const [row] = await rows();
    expect(row).toHaveTextContent("Feed the cat");
  });

  it("moves on to the next day at the family's midnight", async () => {
    // 23:59:30 in Warsaw, with the minute's clock faked so the card's minute comes at once.
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-12-15T22:59:30Z"));
    stubApi({
      ...platform(),
      ...allTasks(() => [
        task({ id: idOf(1), title: "Feed the cat" }),
        task({ id: idOf(2), title: "Take the bins out", dueDate: "2026-12-16" }),
      ]),
    });
    renderApp("/", [tasksSurface]);

    expect((await rows()).map((row) => row.textContent)).toEqual(["Feed the cat Today You"]);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect((await rows()).map((row) => row.textContent)).toEqual([
      "Feed the cat Overdue · Tue, Dec 15 You",
      "Take the bins out Today You",
    ]);
  });

  it("speaks Polish to a Polish member", async () => {
    stubApi({
      ...platform({ language: "pl" }),
      ...allTasks(() => [
        task({ id: idOf(1), title: "Zadzwoń do banku", dueDate: "2026-12-14" }),
        ...Array.from({ length: 6 }, (_, index) =>
          task({ id: idOf(index + 2), title: `Obowiązek ${index + 1}`, assigneeId: null }),
        ),
      ]),
    });
    renderApp("/", [tasksSurface]);

    const [first, second] = await rows("Zadania na dziś i po terminie");
    expect(first).toHaveTextContent("Zadzwoń do banku Po terminie · pon., 14 gru Ty");
    expect(second).toHaveTextContent("Obowiązek 1 Dziś Ktokolwiek");
    expect(screen.getByRole("link", { name: "Twoje zadania na dziś" })).toHaveAttribute(
      "href",
      "/tasks",
    );
    expect(screen.getByRole("link", { name: "Jeszcze 2 zadania" })).toHaveAttribute(
      "href",
      "/tasks",
    );
  });
});
