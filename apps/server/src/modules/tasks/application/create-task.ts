import { randomUUID } from "node:crypto";
import { PointsNeedRewards } from "../domain/errors.ts";
import { newSeries, type Repeat } from "../domain/series.ts";
import { inSeries, newTask, type NewTaskDetails, type Task } from "../domain/task.ts";
import { mayMake, maySetPoints } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { checkAssignee } from "./assignees.ts";
import { requireAllowed } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** What a new task asks for: its fields, and how it repeats. */
export interface NewTaskRequest extends NewTaskDetails {
  /** Null or left out: it doesn't repeat. */
  readonly repeat?: Repeat | null | undefined;
}

/**
 * Makes a task owned by the member, shared unless they make it private, and the series it is the
 * first copy of when it repeats. A task given to another member tells them so.
 */
export class CreateTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskActionNotAllowed` without edit or for a Child setting points, `PointsNeedRewards`
   * for points above 0 while Rewards is off, `PrivateTaskPoints` for points on a private task, `AssigneeNotAllowed` for an assignee who may not be
   * given it, `DueTimeNeedsDate`, `InvalidTaskText` and `InvalidRepeat` for fields the rules refuse.
   */
  async execute(actor: Actor, request: NewTaskRequest): Promise<Task> {
    const {
      tasks,
      series,
      rewards,
      transactions,
      changes,
      notifications,
      members,
      clock,
      reminders,
    } = this.#writing;
    const { repeat, ...details } = request;
    requireAllowed(mayMake(actor));
    // Only a Parent sets points; 0, the default, is no setting, so a Child may send it.
    if ((details.points ?? 0) !== 0) {
      requireAllowed(maySetPoints(actor));
      if (!rewards.isOn()) throw new PointsNeedRewards();
    }
    const at = clock.now();
    const plain = newTask(
      { id: randomUUID(), familyId: actor.familyId, ownerId: actor.memberId, stepId: randomUUID },
      details,
      at,
    );
    const newOne =
      repeat === undefined || repeat === null
        ? null
        : newSeries(
            { id: randomUUID(), familyId: actor.familyId, ownerId: actor.memberId },
            repeat,
            plain.dueDate,
            at,
          );
    const task = newOne === null ? plain : inSeries(plain, newOne);
    transactions.run(() => {
      if (task.assigneeId !== null && !task.private) checkAssignee(members, task.assigneeId);
      if (newOne !== null) series.add(newOne);
      tasks.add(task);
      reminders.syncTask(task);
      changes.taskCreated(task);
    });
    if (task.assigneeId !== null && task.assigneeId !== actor.memberId) {
      await notifications.taskGiven(task, task.assigneeId, actor.memberId);
    }
    return task;
  }
}
