import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Actor } from "./actor.ts";
import type { ConversationReadings } from "./conversation-reading.ts";

/** The caller's unread messages over every conversation they see, as the Chat badge shows them. */
export class CountUnread {
  readonly #chats: ChatRepository;
  readonly #readings: ConversationReadings;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly readings: ConversationReadings;
  }) {
    this.#chats = dependencies.chats;
    this.#readings = dependencies.readings;
  }

  execute(actor: Actor): number {
    return this.#chats
      .listSeenBy(actor.familyId, actor.memberId)
      .reduce(
        (total, conversation) => total + this.#readings.unreadCountOf(actor.memberId, conversation),
        0,
      );
  }
}
