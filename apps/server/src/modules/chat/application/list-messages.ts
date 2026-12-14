import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { cursorOf, parseCursor } from "./message-cursor.ts";
import { seenBy, type SeenConversation } from "./seen-conversation.ts";
import { showMessages, type ShownMessage } from "./shown-message.ts";

/** How many messages a page holds; the route tests hold it to the contracts' `MESSAGES_PAGE_SIZE`. */
export const MESSAGES_PAGE_SIZE = 50;

/** One page of a conversation's messages, newest first, deleted ones included. */
export interface MessagesPage {
  readonly seen: SeenConversation;
  readonly messages: readonly ShownMessage[];
  /** Where the next, older page starts; null when this is the last. */
  readonly nextCursor: string | null;
}

/** A page of the messages of a conversation the member sees. */
export class ListMessages {
  readonly #chats: ChatRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly chats: ChatRepository; readonly members: Members }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /**
   * The newest page, or the one `cursor` starts. Throws `ConversationNotFound` for one the member
   * doesn't see, `InvalidChatInput` for a cursor no page gave.
   */
  execute(actor: Actor, conversationId: string, cursor: string | undefined): MessagesPage {
    const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
    const before = cursor === undefined ? null : parseCursor(cursor);
    // One more than a page tells whether an older page follows.
    const found = this.#chats.listMessages(
      actor.familyId,
      conversationId,
      before,
      MESSAGES_PAGE_SIZE + 1,
    );
    const messages = found.slice(0, MESSAGES_PAGE_SIZE);
    const last = messages.at(-1);
    const nextCursor =
      found.length > MESSAGES_PAGE_SIZE && last !== undefined ? cursorOf(last) : null;
    return { seen, messages: showMessages(this.#chats, actor.familyId, messages), nextCursor };
  }
}
