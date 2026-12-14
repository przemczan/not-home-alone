import type { TaskComment } from "../domain/comment.ts";
import type { CommentRepository } from "../ports/comment-repository.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { Actor } from "./actor.ts";
import { visibleTask } from "./visible-task.ts";

/** A task's comments, oldest first, all at once (docs/tasks/spec.md, Comments). */
export class ListComments {
  readonly #tasks: TaskRepository;
  readonly #comments: CommentRepository;

  constructor(tasks: TaskRepository, comments: CommentRepository) {
    this.#tasks = tasks;
    this.#comments = comments;
  }

  /** Throws `TaskNotFound` for a task that isn't the family's or is another member's private one. */
  execute(actor: Actor, taskId: string): TaskComment[] {
    const task = visibleTask(this.#tasks, actor, taskId);
    return this.#comments.listComments(actor.familyId, task.id);
  }
}
