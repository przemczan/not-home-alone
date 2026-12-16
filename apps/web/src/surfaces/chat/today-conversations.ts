import type { ChatConversation } from "@nothomealone/contracts";

/** How many conversations Today's card lists before it links to the rest. */
export const TODAY_CONVERSATION_LIMIT = 5;

export interface UnreadConversations {
  /** The conversations with unread messages the card lists, the most recently active first. */
  readonly shown: readonly ChatConversation[];
  /** How many more there are than the card lists. */
  readonly more: number;
}

/**
 * The conversations with unread messages, the one with the newest message first, one without any
 * message last, at most `limit` of them. Their order among equals is the list's own, which the
 * sort keeps.
 */
export function unreadConversations(
  conversations: readonly ChatConversation[],
  limit: number = TODAY_CONVERSATION_LIMIT,
): UnreadConversations {
  const unread = conversations
    .filter((conversation) => conversation.unreadCount > 0)
    .toSorted((a, b) => {
      if (a.lastMessageAt === b.lastMessageAt) return 0;
      if (a.lastMessageAt === null) return 1;
      if (b.lastMessageAt === null) return -1;
      return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
    });
  return { shown: unread.slice(0, limit), more: Math.max(unread.length - limit, 0) };
}
