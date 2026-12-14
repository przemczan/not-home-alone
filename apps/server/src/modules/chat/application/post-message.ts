import { randomUUID } from "node:crypto";
import { mayPost } from "../domain/conversation-rules.ts";
import { ChatActionRefused, ConversationClosed } from "../domain/errors.ts";
import type { Message } from "../domain/message.ts";
import { messageText } from "../domain/message-text.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { ruled, seenBy } from "./seen-conversation.ts";
import type { SeenMessage } from "./seen-message.ts";

/** Posts a message as the member. */
export class PostMessage {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ConversationClosed` for a direct
   * message whose other member was removed, `InvalidChatInput` for text the rules refuse.
   */
  execute(actor: Actor, conversationId: string, text: string): SeenMessage {
    const trimmed = messageText(text);
    const at = this.#clock.now();
    const posted = this.#transactions.run((): SeenMessage => {
      const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
      if (seen.closed) throw new ConversationClosed();
      if (!mayPost(actor, ruled(seen))) {
        throw new ChatActionRefused("You may not post in this conversation.");
      }
      const message: Message = {
        id: randomUUID(),
        familyId: actor.familyId,
        conversationId,
        authorId: actor.memberId,
        text: trimmed,
        createdAt: at,
        editedAt: null,
        deletedAt: null,
        deletedBy: null,
      };
      this.#chats.addMessage(message);
      return {
        seen: { ...seen, conversation: { ...seen.conversation, lastMessageAt: at } },
        message,
      };
    });
    this.#changes.messagePosted(posted.seen.conversation, posted.message.id);
    return posted;
  }
}
