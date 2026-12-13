import { randomUUID } from "node:crypto";
import { newTask, type NewTaskDetails, type Task } from "../domain/task.ts";
import { mayMake } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { checkAssignee } from "./assignees.ts";
import { requireAllowed } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Makes a task owned by the member, shared unless they make it private. A task given to another
 * member tells them so.
 */
export class CreateTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskActionNotAllowed` without edit, `AssigneeNotAllowed` for an assignee who may not be
   * given it, `DueTimeNeedsDate` and `InvalidTaskText` for fields the rules refuse.
   */
  async execute(actor: Actor, details: NewTaskDetails): Promise<Task> {
    const { tasks, transactions, changes, notifications, members, clock } = this.#writing;
    requireAllowed(mayMake(actor));
    const task = newTask(
      { id: randomUUID(), familyId: actor.familyId, ownerId: actor.memberId, stepId: randomUUID },
      details,
      clock.now(),
    );
    transactions.run(() => {
      if (task.assigneeId !== null && !task.private) checkAssignee(members, task.assigneeId);
      tasks.add(task);
    });
    changes.taskCreated(task);
    if (task.assigneeId !== null && task.assigneeId !== actor.memberId) {
      await notifications.taskGiven(task, task.assigneeId, actor.memberId);
    }
    return task;
  }
}
