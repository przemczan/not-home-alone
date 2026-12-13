import { InvalidPointsAdjustment } from "./errors.ts";
import type { Task } from "./task.ts";

/** What changed a member's points: a task, a Parent by hand, or a reward (docs/tasks/spec.md, Rewards). */
export type PointsEntryKind =
  "task-approved" | "approval-undone" | "by-hand" | "reward-bought" | "reward-refunded";

/** The most points a change by hand adds or takes away. */
export const POINTS_ADJUSTMENT_MAX = 1000;
/** The longest reason for a change by hand, once trimmed. */
export const POINTS_REASON_MAX_LENGTH = 200;

/**
 * One change to a member's points (docs/tasks/decisions/0011-approval-and-points-as-built.md). A
 * total is the sum of a member's entries, so entries are only ever added: taking points back is an
 * entry of its own. An entry keeps its task's title, so it reads the same once the task is deleted.
 */
export interface PointsEntry {
  readonly id: string;
  readonly familyId: string;
  /** The member whose points changed. */
  readonly memberId: string;
  readonly kind: PointsEntryKind;
  /** Points added, or taken away when below 0. */
  readonly amount: number;
  /** A change by hand's reason; null for the others. */
  readonly reason: string | null;
  /** The task the points were for, while it exists; null for a change by hand or a deleted task. */
  readonly taskId: string | null;
  /** The task's title when the points changed; null for a change by hand or a reward. */
  readonly taskTitle: string | null;
  /** The purchase a `reward-bought` or `reward-refunded` entry is for; null for the others. */
  readonly purchaseId: string | null;
  /** The purchase's reward name, which it keeps from when it was bought; null for the others. */
  readonly rewardName: string | null;
  /** Who made the change: who approved, marked done, undid it or changed it by hand. */
  readonly byMemberId: string;
  readonly createdAt: Date;
}

/**
 * The entry adding a done task's points to its points member, as it is approved or done at once;
 * `byMemberId` is the approving Parent, or who marked it done.
 */
export function taskApprovedEntry(
  task: Task,
  byMemberId: string,
  id: string,
  at: Date,
): PointsEntry {
  return taskEntry(task, "task-approved", task.points, byMemberId, id, at);
}

/** The entry taking a done task's points back from its points member, as a Parent undoes it. */
export function approvalUndoneEntry(
  task: Task,
  byMemberId: string,
  id: string,
  at: Date,
): PointsEntry {
  return taskEntry(task, "approval-undone", -task.points, byMemberId, id, at);
}

/**
 * A Parent's change by hand, with its reason trimmed. An amount of 0 or beyond ±1000, or a reason
 * empty or longer than 200 characters once trimmed, is `InvalidPointsAdjustment`; the contract's
 * schema checks the same first, so this guards the rule for any other caller.
 */
export function byHandEntry(
  change: {
    readonly id: string;
    readonly familyId: string;
    readonly memberId: string;
    readonly amount: number;
    readonly reason: string;
    readonly byMemberId: string;
  },
  at: Date,
): PointsEntry {
  const reason = change.reason.trim();
  if (
    !Number.isSafeInteger(change.amount) ||
    change.amount === 0 ||
    Math.abs(change.amount) > POINTS_ADJUSTMENT_MAX
  ) {
    throw new InvalidPointsAdjustment("The amount must be −1000 to 1000, not 0.");
  }
  if (reason.length === 0 || reason.length > POINTS_REASON_MAX_LENGTH) {
    throw new InvalidPointsAdjustment("The reason must be 1–200 characters.");
  }
  return {
    id: change.id,
    familyId: change.familyId,
    memberId: change.memberId,
    kind: "by-hand",
    amount: change.amount,
    reason,
    taskId: null,
    taskTitle: null,
    purchaseId: null,
    rewardName: null,
    byMemberId: change.byMemberId,
    createdAt: at,
  };
}

function taskEntry(
  task: Task,
  kind: "task-approved" | "approval-undone",
  amount: number,
  byMemberId: string,
  id: string,
  at: Date,
): PointsEntry {
  // A task marked done always has a points member; one without is a bug, not a member to guess.
  if (task.pointsMemberId === null) throw new Error("A task's points have no member to go to");
  return {
    id,
    familyId: task.familyId,
    memberId: task.pointsMemberId,
    kind,
    amount,
    reason: null,
    taskId: task.id,
    taskTitle: task.title,
    purchaseId: null,
    rewardName: null,
    byMemberId,
    createdAt: at,
  };
}
