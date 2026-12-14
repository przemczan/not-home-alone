import { randomUUID } from "node:crypto";
import { listOrder } from "../domain/conversation.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { withClosed, type SeenConversation } from "./seen-conversation.ts";

/**
 * The conversations the member sees: General first, then by their latest message. The family's
 * General is made here on first use, as every client lists before it opens one.
 */
export class ListConversations {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor): SeenConversation[] {
    const conversations = this.#transactions.run(() => {
      this.#chats.ensureGeneral(actor.familyId, randomUUID(), this.#clock.now());
      return this.#chats.listSeenBy(actor.familyId, actor.memberId);
    });
    return conversations
      .toSorted(listOrder)
      .map((conversation) => withClosed(conversation, this.#members));
  }
}
