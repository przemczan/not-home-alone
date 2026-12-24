import { isFamilyWide } from "../domain/conversation.ts";
import { isDeleted } from "../domain/message.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";

/**
 * Whether a member may still see what a chat notification is about, which the platform asks at
 * every delivery: its conversation, or its message for a mention or a closed poll. The platform has
 * already dropped members whose permission on chat is none.
 */
export class NotifiedItems {
  readonly #chats: ChatRepository;

  constructor(chats: ChatRepository) {
    this.#chats = chats;
  }

  /** The conversation is there and the member sees it. */
  conversationVisibleTo(conversationId: string, memberId: string): boolean {
    const conversation = this.#chats.findForMember(memberId, conversationId);
    return (
      conversation !== undefined &&
      (isFamilyWide(conversation) || conversation.memberIds.includes(memberId))
    );
  }

  /** The message is there, not deleted, and the member sees its conversation. */
  messageVisibleTo(messageId: string, memberId: string): boolean {
    const message = this.#chats.findMessageForMember(memberId, messageId);
    return (
      message !== undefined &&
      !isDeleted(message) &&
      this.conversationVisibleTo(message.conversationId, memberId)
    );
  }
}
