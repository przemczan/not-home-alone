import type { Task } from "../domain/task.ts";

/**
 * The notifications tasks sends and takes back. Called after the change has committed; the
 * application decides who gets one, the adapter only sends it.
 */
export interface TaskNotifications {
  /** Tells the task's assignee that `giverId` gave it to them. A failing channel is never the caller's. */
  taskGiven(task: Pick<Task, "id" | "title">, assigneeId: string, giverId: string): Promise<void>;
  /** Takes back the member's notifications of the task, once it is given to someone else. */
  givenTaskTakenBack(taskId: string, memberId: string): void;
  /** Takes back every notification of the task, once it is deleted. */
  taskDeleted(taskId: string): void;
}
