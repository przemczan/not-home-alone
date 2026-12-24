import { describe, expect, it } from "vitest";
import { todayIn } from "../../shell/today.ts";
import { dueGroupOf, groupByDue } from "./task-groups.ts";

describe("the due groups", () => {
  const today = "2026-12-15";

  it("puts a task in Overdue, Today, Coming up or No due date by its day alone", () => {
    expect(dueGroupOf({ dueDate: "2026-12-14" }, today)).toBe("overdue");
    expect(dueGroupOf({ dueDate: today }, today)).toBe("today");
    expect(dueGroupOf({ dueDate: "2027-01-02" }, today)).toBe("upcoming");
    expect(dueGroupOf({ dueDate: null }, today)).toBe("noDate");
  });

  it("keeps the server's order within a group and leaves an empty group out", () => {
    const tasks = [
      { id: "a", dueDate: null },
      { id: "b", dueDate: "2026-12-20" },
      { id: "c", dueDate: null },
      { id: "d", dueDate: "2026-12-01" },
    ];
    expect(
      groupByDue(tasks, today).map(({ group, tasks: grouped }) => [
        group,
        grouped.map((task) => task.id),
      ]),
    ).toEqual([
      ["overdue", ["d"]],
      ["upcoming", ["b"]],
      ["noDate", ["a", "c"]],
    ]);
  });

  it("reads today in the family's time zone", () => {
    const lateEvening = new Date("2026-12-15T23:30:00Z");
    expect(todayIn("Europe/Warsaw", lateEvening)).toBe("2026-12-16");
    expect(todayIn("America/New_York", lateEvening)).toBe("2026-12-15");
  });
});
