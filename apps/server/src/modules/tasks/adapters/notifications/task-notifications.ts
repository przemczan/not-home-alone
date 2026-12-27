import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModuleMembers, ModulePlatform } from "../../../../platform/modules/index.ts";
import type { TaskComment } from "../../domain/comment.ts";
import { taskPath } from "../../domain/task-path.ts";
import type { TaskNotifications } from "../../ports/task-notifications.ts";

// The notification types' names, `tasks.<name>` in full, as tasks.module.ts declares them.
export const TASK_GIVEN = "task-given";
export const TASK_WAITING_FOR_APPROVAL = "task-waiting-for-approval";
export const TASK_APPROVED = "task-approved";
export const TASK_SENT_BACK = "task-sent-back";
export const MENTIONED = "mentioned";

/**
 * Sends tasks' notifications through the platform's notifications port, each opening its task:
 * `task-given` with the name of the member or connection that gave it, `task-waiting-for-approval`
 * with the marker's name and the points, `task-approved` with the points it added and
 * `task-sent-back` with the reason. The bodies with points are plural, so they get `count` besides
 * `points`
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md). `mentioned` opens its task too, but
 * its item is the comment's id, so deleting the comment takes it back; it carries the author's name
 * and the task's title, never the comment's text. Purchases' notifications are rewards'.
 */
export class PlatformTaskNotifications implements TaskNotifications {
  readonly #notifications: ModulePlatform["notifications"];
  readonly #members: Pick<ModuleMembers, "find">;

  constructor(
    notifications: ModulePlatform["notifications"],
    members: Pick<ModuleMembers, "find">,
  ) {
    this.#notifications = notifications;
    this.#members = members;
  }

  async taskGiven(
    task: { readonly id: string; readonly title: string },
    assigneeId: string,
    giverId: string,
  ): Promise<void> {
    await this.#given(task, assigneeId, this.#nameOf(giverId));
  }

  async taskGivenByConnection(
    task: { readonly id: string; readonly title: string },
    assigneeId: string,
    connectionName: string,
  ): Promise<void> {
    await this.#given(task, assigneeId, connectionName);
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

  async #given(
    task: { readonly id: string; readonly title: string },
    assigneeId: string,
    giverName: string,
  ): Promise<void> {
    await this.#notify(TASK_GIVEN, task.id, [assigneeId], { giverName, taskTitle: task.title });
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

  #nameOf(memberId: string): string {
    return this.#members.find(memberId)?.displayName ?? "";
  }
}
