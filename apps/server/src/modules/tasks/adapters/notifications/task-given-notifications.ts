import { TASKS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModuleMembers, ModulePlatform } from "../../../../platform/modules/index.ts";
import type { TaskNotifications } from "../../ports/task-notifications.ts";

/** The notification type's name, `tasks.task-given` in full, as tasks.module.ts declares it. */
export const TASK_GIVEN = "task-given";

/** The app's path of a task, which a notification of it opens. */
export function taskPath(taskId: string): string {
  return `/tasks/${taskId}`;
}

/**
 * Sends tasks' notifications through the platform's notifications port: `task-given`, with the
 * giver's display name and the task's title, opening the task.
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
    await this.#notifications.notify({
      type: `${TASKS_MODULE_KEY}.${TASK_GIVEN}`,
      recipients: { kind: "members", memberIds: [assigneeId] },
      itemId: task.id,
      params: {
        giverName: this.#members.find(giverId)?.displayName ?? "",
        taskTitle: task.title,
      },
      link: taskPath(task.id),
    });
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
}
