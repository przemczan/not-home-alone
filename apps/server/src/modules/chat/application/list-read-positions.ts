import { isFamilyWide } from "../domain/conversation.ts";
import type { ReadPosition } from "../domain/read-position.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { seenBy } from "./seen-conversation.ts";

/**
 * The read positions of a conversation's audience now, which "Seen by" shows: every member who
 * isn't removed for General and family rooms, its members for a private room or direct message.
 */
export class ListReadPositions {
  readonly #chats: ChatRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly chats: ChatRepository; readonly members: Members }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /** Throws `ConversationNotFound` for one the member doesn't see. */
  execute(actor: Actor, conversationId: string): ReadPosition[] {
    const { conversation } = seenBy(
      this.#chats.find(actor.familyId, conversationId),
      actor,
      this.#members,
    );
    const inAudience = (memberId: string) =>
      this.#members.find(memberId) !== undefined &&
      (isFamilyWide(conversation) || conversation.memberIds.includes(memberId));
    return this.#chats
      .listReadPositions(actor.familyId, conversationId)
      .filter((position) => inAudience(position.memberId));
  }
}
