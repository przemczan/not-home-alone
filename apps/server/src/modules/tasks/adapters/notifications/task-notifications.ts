import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModuleMembers, ModulePlatform } from "../../../../platform/modules/index.ts";
import type { TaskComment } from "../../domain/comment.ts";
import type { Purchase } from "../../domain/reward-purchase.ts";
import type { TaskNotifications } from "../../ports/task-notifications.ts";

// The notification types' names, `tasks.<name>` in full, as tasks.module.ts declares them.
export const TASK_GIVEN = "task-given";
export const TASK_WAITING_FOR_APPROVAL = "task-waiting-for-approval";
export const TASK_APPROVED = "task-approved";
export const TASK_SENT_BACK = "task-sent-back";
export const REWARD_PURCHASE_WAITING = "reward-purchase-waiting";
export const PURCHASE_GIVEN = "purchase-given";
export const PURCHASE_TURNED_DOWN = "purchase-turned-down";
export const MENTIONED = "mentioned";

/** The app's path of the rewards, which a notification of a purchase opens. */
export const REWARDS_PATH = "/tasks/rewards";

/** The app's path of a task, which a notification of it opens. */
export function taskPath(taskId: string): string {
  return `/tasks/${taskId}`;
}

/**
 * Sends tasks' notifications through the platform's notifications port, each opening its task:
 * `task-given` with the giver's name, `task-waiting-for-approval` with the marker's name and the
 * points, `task-approved` with the points and `task-sent-back` with the reason. The bodies with
 * points are plural, so they get `count` besides `points`
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md). A purchase's open the rewards, its
 * id their item: `reward-purchase-waiting` with the buyer's name, the reward's name and the points,
 * `purchase-given` with the reward's name and `purchase-turned-down` with the points given back.
 * `mentioned` opens its task too, but its item is the comment's id, so deleting the comment takes
 * it back; it carries the author's name and the task's title, never the comment's text.
 */
export class PlatformTaskNotifications implements TaskNotifications {
  readonly #notifications: ModulePlatform["notifications"];
  readonly #members: Pick<ModuleMembers, "find" | "parents">;

  constructor(
    notifications: ModulePlatform["notifications"],
    members: Pick<ModuleMembers, "find" | "parents">,
  ) {
    this.#notifications = notifications;
    this.#members = members;
  }

  async taskGiven(
    task: { readonly id: string; readonly title: string },
    assigneeId: string,
    giverId: string,
  ): Promise<void> {
    await this.#notify(TASK_GIVEN, task.id, [assigneeId], {
      giverName: this.#nameOf(giverId),
      taskTitle: task.title,
    });
  }

  async taskWaitingForApproval(
    task: { readonly id: string; readonly title: string; readonly points: number },
    markerId: string,
    parentIds: readonly string[],
  ): Promise<void> {
    if (parentIds.length === 0) return;
    await this.#notify(TASK_WAITING_FOR_APPROVAL, task.id, parentIds, {
      memberName: this.#nameOf(markerId),
      taskTitle: task.title,
      points: task.points,
      count: task.points,
    });
  }

  async taskApproved(
    task: { readonly id: string; readonly title: string; readonly points: number },
    memberId: string,
  ): Promise<void> {
    await this.#notify(TASK_APPROVED, task.id, [memberId], {
      taskTitle: task.title,
      points: task.points,
      count: task.points,
    });
  }

  async taskSentBack(
    task: { readonly id: string; readonly title: string },
    memberId: string,
    reason: string,
  ): Promise<void> {
    await this.#notify(TASK_SENT_BACK, task.id, [memberId], { taskTitle: task.title, reason });
  }

  givenTaskTakenBack(taskId: string, memberId: string): void {
    this.#notifications.withdraw({
      moduleKey: TASKS_MODULE_KEY,
      itemId: taskId,
      memberIds: [memberId],
    });
  }

  taskDeleted(taskId: string): void {
    this.#notifications.withdraw({ moduleKey: TASKS_MODULE_KEY, itemId: taskId });
  }

  async rewardPurchaseWaiting(purchase: Purchase, parentIds: readonly string[]): Promise<void> {
    if (parentIds.length === 0) return;
    await this.#notifyOfPurchase(REWARD_PURCHASE_WAITING, purchase.id, parentIds, {
      memberName: this.#nameOf(purchase.memberId),
      rewardName: purchase.rewardName,
      points: purchase.points,
      count: purchase.points,
    });
  }

  async purchaseGiven(purchase: Purchase): Promise<void> {
    await this.#notifyOfPurchase(PURCHASE_GIVEN, purchase.id, [purchase.memberId], {
      rewardName: purchase.rewardName,
    });
  }

  async purchaseTurnedDown(purchase: Purchase): Promise<void> {
    await this.#notifyOfPurchase(PURCHASE_TURNED_DOWN, purchase.id, [purchase.memberId], {
      rewardName: purchase.rewardName,
      points: purchase.points,
      count: purchase.points,
    });
  }

  /**
   * Withdraws by item, so only the Parents' are taken: the buyer's own notification of the same
   * purchase, that it was given or turned down, stays.
   */
  purchaseWaitingTakenBack(purchaseId: string): void {
    const parentIds = this.#members.parents().map((parent) => parent.memberId);
    if (parentIds.length === 0) return;
    this.#notifications.withdraw({
      moduleKey: TASKS_MODULE_KEY,
      itemId: purchaseId,
      memberIds: parentIds,
    });
  }

  async mentioned(
    comment: Pick<TaskComment, "id" | "authorId">,
    task: { readonly id: string; readonly title: string },
    memberIds: readonly string[],
  ): Promise<void> {
    if (memberIds.length === 0) return;
    await this.#notifications.notify({
      type: `${TASKS_MODULE_KEY}.${MENTIONED}`,
      recipients: { kind: "members", memberIds: [...memberIds] },
      itemId: comment.id,
      params: { authorName: this.#nameOf(comment.authorId), taskTitle: task.title },
      link: taskPath(task.id),
    });
  }

  commentDeleted(commentId: string): void {
    this.#notifications.withdraw({ moduleKey: TASKS_MODULE_KEY, itemId: commentId });
  }

  async #notify(
    name: string,
    taskId: string,
    memberIds: readonly string[],
    params: Record<string, string | number>,
  ): Promise<void> {
    await this.#notifications.notify({
      type: `${TASKS_MODULE_KEY}.${name}`,
      recipients: { kind: "members", memberIds: [...memberIds] },
      itemId: taskId,
      params,
      link: taskPath(taskId),
    });
  }

  async #notifyOfPurchase(
    name: string,
    purchaseId: string,
    memberIds: readonly string[],
    params: Record<string, string | number>,
  ): Promise<void> {
    await this.#notifications.notify({
      type: `${TASKS_MODULE_KEY}.${name}`,
      recipients: { kind: "members", memberIds: [...memberIds] },
      itemId: purchaseId,
      params,
      link: REWARDS_PATH,
    });
  }

  #nameOf(memberId: string): string {
    return this.#members.find(memberId)?.displayName ?? "";
  }
}
