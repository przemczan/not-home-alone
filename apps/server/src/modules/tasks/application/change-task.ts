import { randomUUID } from "node:crypto";
import { edit, give, type Task, type TaskEdit } from "../domain/task.ts";
import { mayEdit, mayGive } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { checkAssignee } from "./assignees.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** What a change asks for: the fields to edit, and whom to give the task to when given. */
export interface TaskChangeRequest extends TaskEdit {
  /** A member's id, or null for "anyone"; left out, the task stays given as it is. */
  readonly assigneeId?: string | null | undefined;
}

/**
 * Changes a task's fields and checklist, and gives it when the assignee changes: the member it is
 * given to is told, and the one it was given to loses that notification. A change of nothing tells
 * no one.
 */
export class ChangeTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` without edit,
   * `AssigneeNotAllowed` for an assignee who may not be given it or any other on a private task,
   * `ChecklistStepNotFound` for a step the task lacks, and `DueTimeNeedsDate` and
   * `InvalidTaskText` for fields the rules refuse.
   */
  async execute(actor: Actor, taskId: string, request: TaskChangeRequest): Promise<Task> {
    const { tasks, transactions, changes, notifications, members, clock } = this.#writing;
    const { assigneeId, ...fields } = request;
    const { before, task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayEdit(actor, found));
      const at = clock.now();
      const edited = edit(found, fields, randomUUID, at);
      let given = { task: edited.task, changed: false };
      if (assigneeId !== undefined) {
        requireAllowed(mayGive(actor, found));
        given = give(edited.task, assigneeId, at);
        if (given.changed && assigneeId !== null) checkAssignee(members, assigneeId);
      }
      const change = { task: given.task, changed: edited.changed || given.changed };
      if (change.changed) tasks.update(change.task);
      return { before: found, ...change };
    });
    if (!changed) return task;
    changes.taskChanged(task);
    if (task.assigneeId !== before.assigneeId) {
      if (before.assigneeId !== null) {
        notifications.givenTaskTakenBack(task.id, before.assigneeId);
      }
      if (task.assigneeId !== null && task.assigneeId !== actor.memberId) {
        await notifications.taskGiven(task, task.assigneeId, actor.memberId);
      }
    }
    return task;
  }
}
