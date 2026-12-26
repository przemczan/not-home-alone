import type { Task } from "../domain/task.ts";

/** What a change's audience depends on: whose task it is and whether only they see it. */
export type ChangedTask = Pick<Task, "id" | "ownerId" | "private">;

/**
 * Tells open screens what changed, by ids only, so they fetch what they show again: a private
 * task's changes reach its owner alone. Called in the change's transaction or after it, sent once
 * it commits, never for a change that didn't happen.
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
  /** Marked done, it waits for a Parent's approval; told beside `taskDone`. */
  taskWaitingForApproval(task: ChangedTask): void;
  /** A Parent approved it; told beside `taskStatusChanged`, or `taskDone` when they marked it done. */
  taskApproved(task: ChangedTask): void;
  /** A Parent sent it back; told beside `taskStatusChanged`. */
  taskSentBack(task: ChangedTask): void;
  /**
   * Approving or undoing a task changed the member's points: they and every Parent see them. It is
   * rewards' event, so it reaches nobody while Rewards is off (docs/rewards/spec.md, Live updates).
   */
  pointsChanged(memberId: string): void;
  /** A comment was added to the task: everyone who sees the task hears of it. */
  commentAdded(task: ChangedTask, commentId: string): void;
  /** A comment was deleted from the task: everyone who sees the task hears of it. */
  commentDeleted(task: ChangedTask, commentId: string): void;
}
