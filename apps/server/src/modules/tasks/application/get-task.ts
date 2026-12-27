import type { Task } from "../domain/task.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { Viewer } from "./actor.ts";
import { visibleTask } from "./visible-task.ts";

/** A task with its checklist. */
export class GetTask {
  readonly #tasks: TaskRepository;

  constructor(tasks: TaskRepository) {
    this.#tasks = tasks;
  }

  /** Throws `TaskNotFound` for a task that isn't the family's or is another member's private one. */
  execute(viewer: Viewer, taskId: string): Task {
    return visibleTask(this.#tasks, viewer, taskId);
  }
}
