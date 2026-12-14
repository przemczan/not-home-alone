import { canDeleteComment } from "../domain/comment.ts";
import { CommentDeleteNotAllowed, CommentNotFound } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import { visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Deletes a comment (docs/tasks/spec.md, Comments): its author, a Parent or an admin may. Once
 * deleted, everyone who sees the task hears of it, and its mentions' notifications are taken back.
 */
export class DeleteComment {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `CommentNotFound` for a comment not on
   * the task, and `CommentDeleteNotAllowed` for another member's comment deleted by a Child.
   */
  execute(actor: Actor, taskId: string, commentId: string): void {
    const { tasks, comments, transactions, changes, notifications } = this.#writing;
    const task = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      const comment = comments.findComment(actor.familyId, commentId);
      if (comment === undefined || comment.taskId !== found.id) throw new CommentNotFound();
      if (!canDeleteComment(actor, comment)) throw new CommentDeleteNotAllowed();
      comments.deleteComment(actor.familyId, comment.id);
      return found;
    });
    changes.commentDeleted(task, commentId);
    notifications.commentDeleted(commentId);
  }
}
