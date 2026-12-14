import type { EventComment } from "../domain/comment.ts";

/**
 * The comments on the family's events (docs/calendar/spec.md, Comments); every call names the
 * family it reads or changes, and an id of another family is never found. A comment is on an event
 * or series, or on one of its changed occurrences, by its key; who sees it is who sees the event,
 * which the caller checks. A comment goes with the row it is on, and the event repository reports
 * the ids of those it takes with it.
 */
export interface CommentRepository {
  /**
   * The comments on the event or series (`occurrence` null) or on its changed occurrence with the
   * key, oldest first (then by id).
   */
  listComments(familyId: string, eventId: string, occurrence: string | null): EventComment[];
  findComment(familyId: string, commentId: string): EventComment | undefined;
  /** Saves the comment on its event's row, or its changed occurrence's, which must be there. */
  addComment(comment: EventComment): void;
  /** Deletes the comment. False when there was none. */
  deleteComment(familyId: string, commentId: string): boolean;
}
