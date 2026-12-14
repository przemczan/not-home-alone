import { randomUUID } from "node:crypto";
import { taskApprovedEntry, type PointsEntry } from "../domain/points.ts";
import { approve, pointsAdded, type Task } from "../domain/task.ts";
import { mayApprove } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * A Parent approves a task waiting for approval: it is done, and a `task-approved` entry adds its
 * points to the member who gets them, in the same transaction, who is told
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md). It makes no next copy: marking the
 * copy done made it already. Approving withdraws nothing, as withdrawing works per task and would
 * take the task's other notifications with it.
 */
export class ApproveTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for a Child, and
   * `TaskStateChanged` for a task not waiting, such as one another Parent approved first.
   */
  async execute(actor: Actor, taskId: string): Promise<Task> {
    const { tasks, points, transactions, changes, notifications, clock, reminders } = this.#writing;
    const { task, entry } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayApprove(actor, found));
      const at = clock.now();
      const approved = approve(found, actor.memberId, at).task;
      tasks.update(approved);
      reminders.syncTask(approved);
      // A Parent may have set a waiting task's points to 0, which adds nothing.
      const added: PointsEntry | null = pointsAdded(approved)
        ? taskApprovedEntry(approved, actor.memberId, randomUUID(), at)
        : null;
      if (added !== null) points.add(added);
      return { task: approved, entry: added };
    });
    changes.taskStatusChanged(task);
    if (entry !== null) changes.pointsChanged(entry.memberId);
    if (task.pointsMemberId !== null && task.pointsMemberId !== actor.memberId) {
      await notifications.taskApproved(task, task.pointsMemberId);
    }
    return task;
  }
}
