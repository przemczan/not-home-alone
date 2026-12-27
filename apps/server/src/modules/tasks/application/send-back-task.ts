import { sendBack, type Task } from "../domain/task.ts";
import { maySendBack } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { removeUnchangedNextCopy } from "./series-copies.ts";
import { withdrawDeleted } from "./task-deletion.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * A Parent sends a task waiting for approval back, open again with a reason, which the member who
 * would have got its points is told (docs/tasks/decisions/0011-approval-and-points-as-built.md).
 * A recurring copy's next copy, made as it was marked done, is removed while nobody has changed
 * it, as undoing done does, so the series doesn't run ahead of a chore not yet done.
 */
export class SendBackTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for a Child, and
   * `TaskStateChanged` for a task not waiting, such as one another Parent acted on first.
   */
  async execute(actor: Actor, taskId: string, reason: string): Promise<Task> {
    const { tasks, transactions, changes, notifications, clock, reminders } = this.#writing;
    const { before, task, removal } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(maySendBack(actor, found));
      const at = clock.now();
      const sent = sendBack(found, actor.memberId, reason, at).task;
      const removed = removeUnchangedNextCopy(this.#writing, actor.familyId, found.nextCopyId, at);
      tasks.update(sent);
      reminders.syncTask(sent);
      changes.taskStatusChanged(sent);
      changes.taskSentBack(sent);
      if (removed.removed !== null) changes.taskDeleted(removed.removed.task);
      return { before: found, task: sent, removal: removed };
    });
    if (removal.removed !== null) withdrawDeleted(this.#writing, removal.removed);
    const memberId = before.pointsMemberId;
    if (memberId !== null && memberId !== actor.memberId && task.sentBack !== null) {
      await notifications.taskSentBack(task, memberId, task.sentBack.reason);
    }
    return task;
  }
}
