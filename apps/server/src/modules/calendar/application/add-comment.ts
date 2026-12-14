import { randomUUID } from "node:crypto";
import { newComment, type EventComment } from "../domain/comment.ts";
import { UnknownMention } from "../domain/errors.ts";
import { mayComment } from "../domain/event-permissions.ts";
import type { Actor } from "./actor.ts";
import { commentedOccurrence, commentLink } from "./commented-occurrence.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/**
 * A member who sees an event comments on the occurrence they opened: on a changed occurrence its
 * own row, otherwise the event or series (docs/calendar/spec.md, Comments). Every member it
 * mentions must be of the family, a removed one too, or nothing is saved. Once saved, everyone who
 * sees the event hears of it, and each member mentioned but the author is told; the platform
 * leaves out a removed member, one with none on the calendar, and one who doesn't see the event.
 */
export class AddComment {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * `mentionedMemberIds` are the ids the body's tokens name, each once, as the contracts' parser
   * reads them, so every client and module reads tokens alike. Throws `CalendarEventNotFound` for
   * an event the actor doesn't see, `OccurrenceNotFound` for a key off its schedule,
   * `CalendarActionNotAllowed` without view, `InvalidComment` for a body empty once trimmed or too
   * long, and `UnknownMention` for a mention of an id that isn't of the family.
   */
  async execute(
    actor: Actor,
    eventId: string,
    key: string | undefined,
    body: string,
    mentionedMemberIds: readonly string[],
  ): Promise<EventComment> {
    const { events, comments, members, transactions, changes, commentNotifications, clock } =
      this.#writing;
    const { series, comment } = transactions.run(() => {
      const found = visibleEvent(events, actor, eventId);
      requireAllowed(mayComment(actor, found.event), "comment on");
      const made = newComment(
        {
          id: randomUUID(),
          familyId: actor.familyId,
          eventId: found.event.id,
          occurrence: commentedOccurrence(found, key),
          authorId: actor.memberId,
        },
        body,
        clock.now(),
      );
      const known = members.namesOf(actor.familyId, mentionedMemberIds);
      if (mentionedMemberIds.some((memberId) => !known.has(memberId))) throw new UnknownMention();
      comments.addComment(made);
      return { series: found, comment: made };
    });
    changes.commentAdded(series.event, comment.id);
    const told = mentionedMemberIds.filter((memberId) => memberId !== actor.memberId);
    if (told.length > 0) {
      await commentNotifications.mentioned(
        comment,
        series.event.title,
        commentLink(series, comment.occurrence, clock.now()),
        told,
      );
    }
    return comment;
  }
}
