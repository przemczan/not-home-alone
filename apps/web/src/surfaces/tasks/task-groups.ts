import type { Task } from "@nothomealone/contracts";

/** The groups the open tasks are shown in, by their due date, in this order. */
export const dueGroups = ["overdue", "today", "upcoming", "noDate"] as const;
export type DueGroup = (typeof dueGroups)[number];

/**
 * Today in the family's time zone, `YYYY-MM-DD`: a task's due date is the family's wall clock
 * (docs/tasks/spec.md), so a member away from home still sees today's tasks as the family's today.
 */
export function todayIn(timeZone: string | undefined, now: Date = new Date()): string {
  // en-CA writes a date as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    ...(timeZone === undefined ? {} : { timeZone }),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Which group a task falls in on `today`: a day before it is overdue, whatever its time. */
export function dueGroupOf(task: Pick<Task, "dueDate">, today: string): DueGroup {
  if (task.dueDate === null) return "noDate";
  if (task.dueDate < today) return "overdue";
  return task.dueDate === today ? "today" : "upcoming";
}

/**
 * The tasks in their groups, each keeping the order the server listed them in; a group with no
 * task is left out, so the list shows no empty heading.
 */
export function groupByDue<T extends Pick<Task, "dueDate">>(
  tasks: readonly T[],
  today: string,
): readonly { readonly group: DueGroup; readonly tasks: readonly T[] }[] {
  return dueGroups
    .map((group) => ({ group, tasks: tasks.filter((task) => dueGroupOf(task, today) === group) }))
    .filter((entry) => entry.tasks.length > 0);
}
