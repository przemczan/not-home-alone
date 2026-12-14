import { mayPin } from "../domain/conversation-rules.ts";
import { ChatActionRefused, ConversationClosed, MessageNotFound } from "../domain/errors.ts";
import { isDeleted } from "../domain/message.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { nothingAfterCommit, type AfterCommit } from "./after-commit.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage, type SeenMessage } from "./seen-message.ts";

/**
 * Pins a message for everyone in its conversation, or unpins it, whoever pinned it. A message is
 * pinned once; a conversation has no limit.
 */
export class PinMessage {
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
   * One pinned already stays as it was, and nobody hears of it. Throws `MessageNotFound` for a
   * message the member doesn't see or that is deleted, `ConversationClosed` in a closed direct
   * message.
   */
  pin(actor: Actor, messageId: string): void {
    const at = this.#clock.now();
    this.#change(actor, messageId, ({ seen }) =>
      this.#chats.pin(actor.familyId, seen.conversation.id, messageId, actor.memberId, at),
    );
  }

  /** One that isn't pinned stays as it is. Throws as `pin` does. */
  unpin(actor: Actor, messageId: string): void {
    this.#change(actor, messageId, () => this.#chats.unpin(actor.familyId, messageId));
  }

  /** Runs the change once the rules allow it, telling the audience if it changed anything. */
  #change(actor: Actor, messageId: string, change: (found: SeenMessage) => boolean): void {
    const afterCommit = this.#transactions.run((): AfterCommit => {
      const found = seenMessage(this.#chats, this.#members, actor, messageId);
      if (isDeleted(found.message)) throw new MessageNotFound();
      if (found.seen.closed) throw new ConversationClosed();
      if (!mayPin(actor, ruled(found.seen), found.message)) {
        throw new ChatActionRefused("You may not pin or unpin this message.");
      }
      if (!change(found)) return nothingAfterCommit;
      return () => {
        this.#changes.pinsChanged(found.seen.conversation, messageId);
      };
    });
    afterCommit();
  }
}
