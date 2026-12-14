import { hasMembers, type Conversation } from "../domain/conversation.ts";
import { unreadStartOf, type UnreadSummary } from "../domain/read-position.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";

/** How far a member read a conversation, as its list and page show it. */
export interface ConversationReading extends UnreadSummary {
  /** The last message they read; null while they have read none. */
  readonly lastReadMessageId: string | null;
}

const nothingUnread: ConversationReading = {
  unreadCount: 0,
  lastReadMessageId: null,
  firstUnreadMessageId: null,
};

/**
 * Reads a member's read position and unread messages in a conversation, by the rules of
 * docs/chat/spec.md#messages: with no position, unread messages start once they joined the family,
 * or were added to a private room or direct message, whichever came later.
 */
export class ConversationReadings {
  readonly #chats: ChatRepository;
  readonly #members: Pick<Members, "find">;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Pick<Members, "find">;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /** A removed member reads nothing, so has nothing unread. */
  of(memberId: string, conversation: Conversation): ConversationReading {
    const member = this.#members.find(memberId);
    if (member === undefined) return nothingUnread;
    const { familyId, id: conversationId } = conversation;
    const position = this.#chats.findReadPosition(familyId, conversationId, memberId);
    const addedAt = hasMembers(conversation)
      ? (this.#chats.addedAtOf(familyId, conversationId, memberId) ?? null)
      : null;
    const start = unreadStartOf({ position, joinedAt: member.joinedAt, addedAt });
    return {
      ...this.#chats.unreadOf(familyId, conversationId, memberId, start),
      lastReadMessageId: position?.messageId ?? null,
    };
  }

  unreadCountOf(memberId: string, conversation: Conversation): number {
    return this.of(memberId, conversation).unreadCount;
  }
}
