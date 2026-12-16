import { describe, expect, it } from "vitest";
import { dueTodayOrOverdue } from "./today-tasks.ts";

const ME = "me";
const OTHER = "other";
const today = "2026-12-15";

/** A task as the Today card reads it, open and given to the member unless told otherwise. */
const task = (
  id: string,
  overrides: Partial<{
    status: "open" | "waiting-for-approval" | "done";
    dueDate: string | null;
    assigneeId: string | null;
  }> = {},
) => ({
  id,
  status: "open" as const,
  dueDate: today,
  assigneeId: ME as string | null,
  ...overrides,
});

const ids = (tasks: readonly { readonly id: string }[]) => tasks.map((kept) => kept.id);

describe("the tasks due today or overdue", () => {
  it("keeps the member's own tasks and Anyone's", () => {
    expect(
      ids(dueTodayOrOverdue([task("own"), task("anyone", { assigneeId: null })], ME, today)),
    ).toEqual(["own", "anyone"]);
  });

  it("leaves out another member's, waiting and done tasks, those with no date and those to come", () => {
    const tasks = [
      task("other", { assigneeId: OTHER }),
      task("waiting", { status: "waiting-for-approval" }),
      task("done", { status: "done" }),
      task("no-date", { dueDate: null }),
      task("tomorrow", { dueDate: "2026-12-16" }),
    ];
    expect(dueTodayOrOverdue(tasks, ME, today)).toEqual([]);
  });

  it("puts the overdue tasks before today's, each keeping the server's order", () => {
    const tasks = [
      task("today-a"),
      task("overdue-a", { dueDate: "2026-12-14" }),
      task("today-b", { assigneeId: null }),
      task("overdue-b", { dueDate: "2026-11-30" }),
    ];
    expect(ids(dueTodayOrOverdue(tasks, ME, today))).toEqual([
      "overdue-a",
      "overdue-b",
      "today-a",
      "today-b",
    ]);
  });

  it("moves with the day: today's task becomes overdue and tomorrow's comes in", () => {
    const tasks = [task("today"), task("tomorrow", { dueDate: "2026-12-16" })];
    expect(ids(dueTodayOrOverdue(tasks, ME, today))).toEqual(["today"]);
    expect(ids(dueTodayOrOverdue(tasks, ME, "2026-12-16"))).toEqual(["today", "tomorrow"]);
  });
});
