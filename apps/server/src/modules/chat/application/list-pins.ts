import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { seenBy, type SeenConversation } from "./seen-conversation.ts";
import { showMessages, type ShownMessage } from "./shown-message.ts";

/** A conversation's pinned messages, each with its pin. */
export interface PinnedMessages {
  readonly seen: SeenConversation;
  /** The latest pinned first; each one's `pinned` is set. */
  readonly messages: readonly ShownMessage[];
}

/** The pinned messages of a conversation the member sees. */
export class ListPins {
  readonly #chats: ChatRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly chats: ChatRepository; readonly members: Members }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /** Throws `ConversationNotFound` for one the member doesn't see. */
  execute(actor: Actor, conversationId: string): PinnedMessages {
    const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
    const pinned = this.#chats.listPinned(actor.familyId, conversationId);
    return { seen, messages: showMessages(this.#chats, actor.familyId, pinned) };
  }
}
