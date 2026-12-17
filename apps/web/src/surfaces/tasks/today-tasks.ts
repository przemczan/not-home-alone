import type { Task } from "@nothomealone/contracts";
import { dueGroupOf } from "./task-groups.ts";

/** The fields of a task the Today card picks its tasks by. */
type TodayCandidate = Pick<Task, "status" | "dueDate" | "assigneeId">;

/**
 * The tasks on the member's Today card: open, due on `today` or before it, and given to them or to
 * Anyone, overdue ones first, each group keeping the server's order. A task waiting for approval
 * is left out, as the member already did their part; another member's task is theirs to see to.
 * Each kept task has its due date.
 */
export function dueTodayOrOverdue<T extends TodayCandidate>(
  tasks: readonly T[],
  memberId: string,
  today: string,
): readonly (T & { readonly dueDate: string })[] {
  const due = tasks.filter(
    (task): task is T & { readonly dueDate: string } =>
      task.status === "open" &&
      task.dueDate !== null &&
      task.dueDate <= today &&
      (task.assigneeId === memberId || task.assigneeId === null),
  );
  return [
    ...due.filter((task) => dueGroupOf(task, today) === "overdue"),
    ...due.filter((task) => dueGroupOf(task, today) === "today"),
  ];
}
