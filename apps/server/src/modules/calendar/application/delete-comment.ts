import { canDeleteComment } from "../domain/comment.ts";
import { CommentDeleteNotAllowed, CommentNotFound } from "../domain/errors.ts";
import { mayComment } from "../domain/event-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/**
 * Deletes a comment on an event or one of its changed occurrences (docs/calendar/spec.md,
 * Comments): its author, a Parent or an admin may. Once deleted, everyone who sees the event hears
 * of it, and its mentions' notifications are taken back.
 */
export class DeleteComment {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `CalendarEventNotFound` for an event the actor doesn't see, `CalendarActionNotAllowed`
   * without view, `CommentNotFound` for a comment not on the event, and `CommentDeleteNotAllowed`
   * for another member's comment deleted by a Child.
   */
  execute(actor: Actor, eventId: string, commentId: string): void {
    const { events, comments, transactions, changes, commentNotifications } = this.#writing;
    const event = transactions.run(() => {
      const { event: found } = visibleEvent(events, actor, eventId);
      requireAllowed(mayComment(actor, found), "comment on");
      const comment = comments.findComment(actor.familyId, commentId);
      if (comment === undefined || comment.eventId !== found.id) throw new CommentNotFound();
      if (!canDeleteComment(actor, comment)) throw new CommentDeleteNotAllowed();
      comments.deleteComment(actor.familyId, comment.id);
      return found;
    });
    changes.commentDeleted(event, commentId);
    commentNotifications.commentsDeleted([commentId]);
  }
}
