import { mayDeleteMessage } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { MessageDeletion } from "./message-deletion.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage } from "./seen-message.ts";

/** Deletes a message: by its author, or in General and family rooms also by a Parent or an admin. */
export class DeleteMessage {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #messageDeletion: MessageDeletion;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly messageDeletion: MessageDeletion;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#messageDeletion = dependencies.messageDeletion;
    this.#clock = dependencies.clock;
  }

  /**
   * A message deleted already stays as it is. Throws `MessageNotFound` for one the member doesn't
   * see, `ChatActionRefused` for one they may not delete.
   */
  execute(actor: Actor, messageId: string): void {
    const at = this.#clock.now();
    const afterCommit = this.#transactions.run(() => {
      const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
      if (!mayDeleteMessage(actor, ruled(seen), message)) {
        throw new ChatActionRefused("You may not delete this message.");
      }
      return this.#messageDeletion.delete(seen.conversation, message, actor.memberId, at);
    });
    afterCommit();
  }
}
