import type { Task } from "../domain/task.ts";

/** What a change's audience depends on: whose task it is and whether only they see it. */
export type ChangedTask = Pick<Task, "id" | "ownerId" | "private">;

/**
 * Tells open screens what changed, by ids only, so they fetch what they show again: a private
 * task's changes reach its owner alone. Called after the change has committed, never for a change
 * that didn't happen.
 */
export interface TaskChanges {
  taskCreated(task: ChangedTask): void;
  /** Its fields or checklist changed, or it was given to someone. */
  taskChanged(task: ChangedTask): void;
  taskDone(task: ChangedTask): void;
  taskUndone(task: ChangedTask): void;
  taskDeleted(task: ChangedTask): void;
  /** A private task was shared, so everyone who sees tasks sees it now. */
  taskShown(task: ChangedTask): void;
  /** It was approved or sent back, so its status changed apart from marking done or undoing it. */
  taskStatusChanged(task: ChangedTask): void;
  /** An entry changed the member's points: they and every Parent see them. */
  pointsChanged(memberId: string): void;
  /** A reward was made, changed or deleted: every member with view refetches the rewards. */
  rewardChanged(rewardId: string): void;
  /** A purchase was made, given or turned down: its buyer and every Parent see it. */
  purchaseChanged(purchaseId: string, memberId: string): void;
  /** A comment was added to the task: everyone who sees the task hears of it. */
  commentAdded(task: ChangedTask, commentId: string): void;
  /** A comment was deleted from the task: everyone who sees the task hears of it. */
  commentDeleted(task: ChangedTask, commentId: string): void;
}
