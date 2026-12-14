/**
 * A place in a conversation's order: messages are ordered by when they were posted, then by id, so
 * two posted in the same millisecond still have one order.
 */
export interface MessagePlace {
  readonly id: string;
  readonly createdAt: Date;
}

/** The last message a member read in a conversation; only they move it (docs/chat/spec.md#messages). */
export interface ReadPosition {
  readonly familyId: string;
  readonly conversationId: string;
  readonly memberId: string;
  readonly messageId: string;
  /** The message's own time, so a position compares with messages without reading them. */
  readonly messageCreatedAt: Date;
  /** When the position last moved. */
  readonly updatedAt: Date;
}

/**
 * Where a member's unread messages start: after their position's message, or, with none, after a
 * moment, with `id` null, so every message posted then or before is read.
 */
export interface UnreadStart {
  readonly createdAt: Date;
  readonly id: string | null;
}

/** What says where a member's unread messages start in a conversation. */
export interface UnreadStartInputs {
  readonly position: ReadPosition | undefined;
  /** When the member joined the family. */
  readonly joinedAt: Date;
  /** When they were added to a private room or direct message; null for General and family rooms. */
  readonly addedAt: Date | null;
}

/** Whether `place` comes after `other` in the conversation's order. */
export function isAfter(place: MessagePlace, other: MessagePlace): boolean {
  const difference = place.createdAt.getTime() - other.createdAt.getTime();
  return difference > 0 || (difference === 0 && place.id > other.id);
}

/** Whether setting the position to `message` moves it: a position only moves forward. */
export function movesForward(position: ReadPosition | undefined, message: MessagePlace): boolean {
  return (
    position === undefined ||
    isAfter(message, { id: position.messageId, createdAt: position.messageCreatedAt })
  );
}

/**
 * Where unread messages start: after the member's position, or, with none, after the latest of
 * when they joined the family and when they were added. So a member added later sees the history
 * but not as unread, and a new member doesn't find General full of unread messages.
 */
export function unreadStartOf({ position, joinedAt, addedAt }: UnreadStartInputs): UnreadStart {
  if (position !== undefined) {
    return { createdAt: position.messageCreatedAt, id: position.messageId };
  }
  const startedAt = addedAt !== null && addedAt.getTime() > joinedAt.getTime() ? addedAt : joinedAt;
  return { createdAt: startedAt, id: null };
}

/** How many unread messages a member has in a conversation, and the oldest of them. */
export interface UnreadSummary {
  readonly unreadCount: number;
  readonly firstUnreadMessageId: string | null;
}
