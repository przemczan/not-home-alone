import { InvalidComment } from "./errors.ts";
import type { TaskActor } from "./task-permissions.ts";

/** The contracts' `commentBodySchema` holds the same rule for the clients. */
export const COMMENT_MAX_LENGTH = 2000;

/**
 * A comment on a task (docs/tasks/spec.md, Comments): plain text, a mention stored as the token
 * `<@memberId>`. A comment is never changed; it goes with its task.
 */
export interface TaskComment {
  readonly id: string;
  readonly familyId: string;
  readonly taskId: string;
  /** The member who wrote it; a removed member's comments stay, naming them. */
  readonly authorId: string;
  /** Trimmed, 1–2000 characters. */
  readonly body: string;
  readonly createdAt: Date;
}

/** Who writes a new comment, on which task, under which id. */
export interface NewCommentIds {
  readonly id: string;
  readonly familyId: string;
  readonly taskId: string;
  readonly authorId: string;
}

/**
 * A new comment, its body trimmed and checked as the contracts' `commentBodySchema` checks it.
 * Throws `InvalidComment` for a body empty once trimmed or too long.
 */
export function newComment(ids: NewCommentIds, body: string, at: Date): TaskComment {
  const trimmed = body.trim();
  if (trimmed.length === 0) throw new InvalidComment("A comment can't be empty.");
  if (trimmed.length > COMMENT_MAX_LENGTH) {
    throw new InvalidComment(`A comment is at most ${String(COMMENT_MAX_LENGTH)} characters long.`);
  }
  return { ...ids, body: trimmed, createdAt: at };
}

/** A comment is deleted by its author, a Parent or an admin; nobody changes one. */
export function canDeleteComment(
  actor: Pick<TaskActor, "memberId" | "role" | "isAdmin">,
  comment: Pick<TaskComment, "authorId">,
): boolean {
  return comment.authorId === actor.memberId || actor.role === "parent" || actor.isAdmin;
}
