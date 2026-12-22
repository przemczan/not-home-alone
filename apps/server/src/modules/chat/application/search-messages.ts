import { normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { cursorOf, parseCursor } from "./message-cursor.ts";
import { seenBy, withClosed, type SeenConversation } from "./seen-conversation.ts";
import { showMessages, type ShownSeenMessage } from "./shown-message.ts";

export interface MessageSearch {
  readonly query: string;
  /** The conversation to search; every one the member sees when left out. */
  readonly conversationId?: string | undefined;
  readonly cursor?: string | undefined;
}

/** One page of the messages found, newest first, never a deleted one. */
export interface FoundMessagesPage {
  readonly messages: readonly ShownSeenMessage[];
  /** How many are found in all. */
  readonly total: number;
  /** Where the next, older page starts; null when this is the last. */
  readonly nextCursor: string | null;
}

/** Finds messages by their text in the conversations the member sees (docs/chat/spec.md#search). */
export class SearchMessages {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #pageSize: number;

  constructor(
    dependencies: { readonly chats: ChatRepository; readonly members: Members },
    pageSize: number,
  ) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#pageSize = pageSize;
  }

  /**
   * Throws `ConversationNotFound` for a conversation the member doesn't see, `InvalidChatInput` for
   * a cursor no page gave.
   */
  execute(actor: Actor, search: MessageSearch): FoundMessagesPage {
    const seenById = new Map(
      this.#searched(actor, search.conversationId).map((seen) => [seen.conversation.id, seen]),
    );
    const { messages: found, total } = this.#chats.searchMessages(
      actor.familyId,
      { conversationIds: [...seenById.keys()], words: wordsOf(normalisedName(search.query)) },
      search.cursor === undefined ? null : parseCursor(search.cursor),
      // One more than a page tells whether an older page follows.
      this.#pageSize + 1,
    );
    const page = found.slice(0, this.#pageSize);
    const last = page.at(-1);
    return {
      messages: showMessages(this.#chats, actor.familyId, page).map((message) => {
        const seen = seenById.get(message.conversationId);
        if (seen === undefined) throw new Error("A message found is in a conversation searched");
        return { seen, message };
      }),
      total,
      nextCursor: found.length > this.#pageSize && last !== undefined ? cursorOf(last) : null,
    };
  }

  #searched(actor: Actor, conversationId: string | undefined): SeenConversation[] {
    if (conversationId !== undefined) {
      return [seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members)];
    }
    return this.#chats
      .listSeenBy(actor.familyId, actor.memberId)
      .map((conversation) => withClosed(conversation, this.#members));
  }
}
