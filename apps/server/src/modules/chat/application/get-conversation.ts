import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { seenBy, type SeenConversation } from "./seen-conversation.ts";

/** A conversation the member sees. */
export class GetConversation {
  readonly #chats: ChatRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly chats: ChatRepository; readonly members: Members }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /** Throws `ConversationNotFound` for one the member doesn't see. */
  execute(actor: Actor, conversationId: string): SeenConversation {
    return seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
  }
}
