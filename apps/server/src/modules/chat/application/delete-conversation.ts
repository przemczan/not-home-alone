import { mayDelete } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConversationDeletion } from "./conversation-deletion.ts";
import { ruled, seenBy } from "./seen-conversation.ts";

/** Deletes a room with all its messages, by whoever the rules let. */
export class DeleteConversation {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #conversationDeletion: ConversationDeletion;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly conversationDeletion: ConversationDeletion;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#conversationDeletion = dependencies.conversationDeletion;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ChatActionRefused` for one they
   * may not delete, such as General or a direct message.
   */
  execute(actor: Actor, conversationId: string): void {
    const afterCommit = this.#transactions.run(() => {
      const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
      if (!mayDelete(actor, ruled(seen))) {
        throw new ChatActionRefused("You may not delete this conversation.");
      }
      return this.#conversationDeletion.delete(seen.conversation);
    });
    afterCommit();
  }
}
