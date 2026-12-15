import { InvalidPointsAdjustment } from "./errors.ts";

/** What changed a member's points: a task, a Parent by hand, or a reward (docs/rewards/spec.md). */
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
 * Tasks writes the `task-approved` and `approval-undone` entries itself, in the transaction that
 * approves or undoes the task; rewards only reads them.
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
