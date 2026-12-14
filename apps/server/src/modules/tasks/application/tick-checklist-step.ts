import { tickStep, type Task } from "../domain/task.ts";
import { mayTickSteps } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Ticks a step of a task's checklist. A ticked step stays as it is and tells no one.
 */
export class TickChecklistStep {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one whose
   * checklist they may not tick, `ChecklistStepNotFound` for a step the task lacks.
   */
  execute(actor: Actor, taskId: string, stepId: string): Task {
    const { tasks, transactions, changes, clock } = this.#writing;
    const { task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayTickSteps(actor, found));
      const change = tickStep(found, stepId, clock.now());
      if (change.changed) tasks.update(change.task);
      return change;
    });
    if (changed) changes.taskChanged(task);
    return task;
  }
}
