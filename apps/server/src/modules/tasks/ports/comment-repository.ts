import type { TaskComment } from "../domain/comment.ts";

/**
 * The comments on the family's tasks (docs/tasks/spec.md, Comments); every call names the family
 * it reads or changes, and an id of another family is never found. Who sees a comment is who sees
 * its task, which the caller checks. A task's comments go with it.
 */
export interface CommentRepository {
  /** The task's comments, oldest first (then by id). */
  listComments(familyId: string, taskId: string): TaskComment[];
  findComment(familyId: string, commentId: string): TaskComment | undefined;
  addComment(comment: TaskComment): void;
  /** Deletes the comment. False when there was none. */
  deleteComment(familyId: string, commentId: string): boolean;
  /** The ids of the task's comments, in no particular order, read before the task is deleted. */
  commentIdsOf(familyId: string, taskId: string): string[];
  /**
   * Those of `memberIds` that are members of the family, a removed member too, since their row
   * stays; an unknown id or another family's member is left out.
   */
  familyMembersOf(familyId: string, memberIds: readonly string[]): ReadonlySet<string>;
}
