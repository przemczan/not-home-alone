import { randomUUID } from "node:crypto";
import { newComment, type TaskComment } from "../domain/comment.ts";
import { UnknownMention } from "../domain/errors.ts";
import type { Actor } from "./actor.ts";
import { visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * A member who sees a task comments on it (docs/tasks/spec.md, Comments). Every member it mentions
 * must be of the family, a removed one too, or nothing is saved. Once saved, everyone who sees the
 * task hears of it, and each member mentioned but the author is told; the platform leaves out a
 * removed member, one with none on tasks, and one who doesn't see the task.
 */
export class AddComment {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * `mentionedMemberIds` are the ids the body's tokens name, each once, as the contracts' parser
   * reads them, so every client and module reads tokens alike. Throws `TaskNotFound` for a task the
   * actor doesn't see, `InvalidComment` for a body empty once trimmed or too long, and
   * `UnknownMention` for a mention of an id that isn't of the family.
   */
  async execute(
    actor: Actor,
    taskId: string,
    body: string,
    mentionedMemberIds: readonly string[],
  ): Promise<TaskComment> {
    const { tasks, comments, transactions, changes, notifications, clock } = this.#writing;
    const { task, comment, mentioned } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      const made = newComment(
        { id: randomUUID(), familyId: actor.familyId, taskId: found.id, authorId: actor.memberId },
        body,
        clock.now(),
      );
      const known = comments.familyMembersOf(actor.familyId, mentionedMemberIds);
      if (mentionedMemberIds.some((memberId) => !known.has(memberId))) throw new UnknownMention();
      comments.addComment(made);
      return { task: found, comment: made, mentioned: mentionedMemberIds };
    });
    changes.commentAdded(task, comment.id);
    const told = mentioned.filter((memberId) => memberId !== actor.memberId);
    if (told.length > 0) await notifications.mentioned(comment, task, told);
    return comment;
  }
}
