import { randomUUID } from "node:crypto";
import { newTask, type NewTaskDetails, type Task } from "../domain/task.ts";
import { checkAssignee } from "./assignees.ts";
import type { TaskWriting } from "./writing.ts";

/** The connection a task is made by, such as Home Assistant. */
export interface TaskConnection {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
}

/** What a connection may set on a task: it is always shared, with no points and no repeat. */
export type ConnectionTaskDetails = Omit<NewTaskDetails, "private" | "points" | "checklist">;

/**
 * Makes a shared task owned by a connection rather than a member
 * (docs/integrations/home-assistant.md#creating-a-task).
 */
export class AddConnectionTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `AssigneeNotAllowed` for an assignee who may not be given it, `DueTimeNeedsDate` and
   * `InvalidTaskText` for fields the rules refuse.
   */
  add(connection: TaskConnection, details: ConnectionTaskDetails): Task {
    const { tasks, transactions, members, clock, reminders } = this.#writing;
    const task = newTask(
      {
        id: randomUUID(),
        familyId: connection.familyId,
        ownerId: null,
        ownerConnectionId: connection.id,
        stepId: randomUUID,
      },
      details,
      clock.now(),
    );
    transactions.run(() => {
      if (task.assigneeId !== null) checkAssignee(members, task.assigneeId);
      tasks.add(task);
      reminders.syncTask(task);
    });
    return task;
  }

  /** Tells open screens and the assignee, once the task is committed. */
  async announce(task: Task, connectionName: string): Promise<void> {
    const { changes, notifications } = this.#writing;
    changes.taskCreated(task);
    if (task.assigneeId !== null) {
      await notifications.taskGivenByConnection(task, task.assigneeId, connectionName);
    }
  }
}
