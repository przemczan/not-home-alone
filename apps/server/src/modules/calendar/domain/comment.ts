import { InvalidComment } from "./errors.ts";
import type { CalendarActor } from "./event-permissions.ts";

/** The contracts' `commentBodySchema` holds the same rule for the clients. */
export const COMMENT_MAX_LENGTH = 2000;

/**
 * A comment on an event (docs/calendar/spec.md, Comments): plain text, a mention stored as the
 * token `<@memberId>`. It is on the row that was opened: the event or series, or a changed
 * occurrence's own row. A comment is never changed; it goes with its row.
 */
export interface EventComment {
  readonly id: string;
  readonly familyId: string;
  /** The event's or series' id, whichever row the comment is on. */
  readonly eventId: string;
  /** The changed occurrence it is on, by its key; null for one on the event or series. */
  readonly occurrence: string | null;
  /** The member who wrote it; a removed member's comments stay, naming them. */
  readonly authorId: string;
  /** Trimmed, 1–2000 characters. */
  readonly body: string;
  readonly createdAt: Date;
}

/** Who writes a new comment, on which row, under which id. */
export type NewCommentIds = Pick<
  EventComment,
  "id" | "familyId" | "eventId" | "occurrence" | "authorId"
>;

/**
 * A new comment, its body trimmed and checked as the contracts' `commentBodySchema` checks it.
 * Throws `InvalidComment` for a body empty once trimmed or too long.
 */
export function newComment(ids: NewCommentIds, body: string, at: Date): EventComment {
  const trimmed = body.trim();
  if (trimmed.length === 0) throw new InvalidComment("A comment can't be empty.");
  if (trimmed.length > COMMENT_MAX_LENGTH) {
    throw new InvalidComment(`A comment is at most ${String(COMMENT_MAX_LENGTH)} characters long.`);
  }
  return { ...ids, body: trimmed, createdAt: at };
}

/** A comment is deleted by its author, a Parent or an admin; nobody changes one. */
export function canDeleteComment(
  actor: Pick<CalendarActor, "memberId" | "role" | "isAdmin">,
  comment: Pick<EventComment, "authorId">,
): boolean {
  return comment.authorId === actor.memberId || actor.role === "parent" || actor.isAdmin;
}
