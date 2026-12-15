import type { Task } from "./task.ts";

/**
 * A change to a member's points a task makes (docs/tasks/decisions/0011-approval-and-points-as-built.md):
 * approving it, or done at once, adds its points; undoing it takes back what it added. Tasks writes
 * these in the transaction that changes the task; the rest of the points history is rewards'
 * (docs/rewards/spec.md). An entry keeps the task's title, so it reads the same once the task is
 * deleted.
 */
export interface TaskPointsEntry {
  readonly id: string;
  readonly familyId: string;
  /** The member whose points changed: the task's points member. */
  readonly memberId: string;
  readonly kind: "task-approved" | "approval-undone";
  /** Points added, or taken away when below 0; never 0. */
  readonly amount: number;
  readonly taskId: string;
  /** The task's title when the points changed. */
  readonly taskTitle: string;
  /** Who approved it, marked it done or undid it. */
  readonly byMemberId: string;
  readonly createdAt: Date;
}

/**
 * The entry adding `points` to a task's points member as it is approved or done at once;
 * `byMemberId` is the approving Parent, or who marked it done.
 */
export function taskApprovedEntry(
  task: Task,
  points: number,
  byMemberId: string,
  id: string,
  at: Date,
): TaskPointsEntry {
  return taskEntry(task, "task-approved", points, byMemberId, id, at);
}

/** The entry taking back the `added` points the task's history shows it added, as it is undone. */
export function approvalUndoneEntry(
  task: Task,
  added: number,
  byMemberId: string,
  id: string,
  at: Date,
): TaskPointsEntry {
  return taskEntry(task, "approval-undone", -added, byMemberId, id, at);
}

function taskEntry(
  task: Task,
  kind: TaskPointsEntry["kind"],
  amount: number,
  byMemberId: string,
  id: string,
  at: Date,
): TaskPointsEntry {
  // A task marked done always has a points member; one without is a bug, not a member to guess.
  if (task.pointsMemberId === null) throw new Error("A task's points have no member to go to");
  return {
    id,
    familyId: task.familyId,
    memberId: task.pointsMemberId,
    kind,
    amount,
    taskId: task.id,
    taskTitle: task.title,
    byMemberId,
    createdAt: at,
  };
}
