import type { TaskComment } from "../domain/comment.ts";
import type { Purchase } from "../domain/reward-purchase.ts";
import type { Task } from "../domain/task.ts";

/**
 * The notifications tasks sends and takes back. Called after the change has committed; the
 * application decides who gets one, the adapter only sends it.
 */
export interface TaskNotifications {
  /** Tells the task's assignee that `giverId` gave it to them. A failing channel is never the caller's. */
  taskGiven(task: Pick<Task, "id" | "title">, assigneeId: string, giverId: string): Promise<void>;
  /**
   * Tells each of `parentIds` that `markerId` marked the task done and it waits for approval. A
   * failing channel is never the caller's.
   */
  taskWaitingForApproval(
    task: Pick<Task, "id" | "title" | "points">,
    markerId: string,
    parentIds: readonly string[],
  ): Promise<void>;
  /** Tells the member who gets the task's points that it was approved, and its points added. */
  taskApproved(task: Pick<Task, "id" | "title" | "points">, memberId: string): Promise<void>;
  /** Tells the member who would have got the task's points that it was sent back, and why. */
  taskSentBack(task: Pick<Task, "id" | "title">, memberId: string, reason: string): Promise<void>;
  /** Takes back the member's notifications of the task, once it is given to someone else. */
  givenTaskTakenBack(taskId: string, memberId: string): void;
  /** Takes back every notification of the task, once it is deleted. */
  taskDeleted(taskId: string): void;
  /** Tells each of `parentIds` that a Child bought a reward and the purchase waits for them. */
  rewardPurchaseWaiting(purchase: Purchase, parentIds: readonly string[]): Promise<void>;
  /** Tells the buyer that a Parent gave their purchase. */
  purchaseGiven(purchase: Purchase): Promise<void>;
  /** Tells the buyer that a Parent turned their purchase down and the points came back. */
  purchaseTurnedDown(purchase: Purchase): Promise<void>;
  /** Takes back every Parent's notification that the purchase waits, once it is decided or its buyer removed. */
  purchaseWaitingTakenBack(purchaseId: string): void;
  /**
   * Tells each of `memberIds` that the comment's author mentioned them on the task. The texts never
   * hold the comment's body. A failing channel is never the caller's.
   */
  mentioned(
    comment: Pick<TaskComment, "id" | "authorId">,
    task: Pick<Task, "id" | "title">,
    memberIds: readonly string[],
  ): Promise<void>;
  /** Takes back every notification of the comment's mentions, once it or its task is deleted. */
  commentDeleted(commentId: string): void;
}
