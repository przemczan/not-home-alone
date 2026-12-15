import type { TaskPointsEntry } from "../domain/task-points.ts";

/**
 * The points tasks adds and takes back, inside the transaction that approves or undoes the task
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md). The points history itself, its
 * totals and every other entry are rewards' (docs/rewards/spec.md); every call names the family.
 */
export interface TaskPoints {
  add(entry: TaskPointsEntry): void;
  /**
   * The points the task's entries add up to now: what approving it added that no undo has taken
   * back yet. 0 for a task never approved, or approved while Rewards was off.
   */
  addedFor(familyId: string, taskId: string): number;
  /** {@link addedFor} for each of the tasks at once; a task with no entries is left out. */
  addedForEach(familyId: string, taskIds: readonly string[]): ReadonlyMap<string, number>;
}
