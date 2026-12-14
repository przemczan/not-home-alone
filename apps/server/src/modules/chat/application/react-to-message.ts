import { mayReact } from "../domain/conversation-rules.ts";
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

/** Gives the member's reaction to a message, or takes it off: several emoji a member, each once. */
export class ReactToMessage {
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
   * Gives `emoji`, one of the set, which the HTTP adapter checks against the contracts'. Giving it
   * again changes nothing, and nobody hears of it. Throws `MessageNotFound` for a message the
   * member doesn't see or that is deleted, `ConversationClosed` in a closed direct message.
   */
  add(actor: Actor, messageId: string, emoji: string): void {
    const at = this.#clock.now();
    this.#change(actor, messageId, ({ seen, message }) =>
      this.#chats.addReaction({
        familyId: actor.familyId,
        conversationId: seen.conversation.id,
        messageId: message.id,
        memberId: actor.memberId,
        emoji,
        createdAt: at,
      }),
    );
  }

  /** Taking off one that isn't there changes nothing. Throws as `add` does. */
  remove(actor: Actor, messageId: string, emoji: string): void {
    this.#change(actor, messageId, () =>
      this.#chats.removeReaction(actor.familyId, messageId, actor.memberId, emoji),
    );
  }

  /** Runs the change once the rules allow it, telling the audience if it changed anything. */
  #change(actor: Actor, messageId: string, change: (found: SeenMessage) => boolean): void {
    const afterCommit = this.#transactions.run((): AfterCommit => {
      const found = seenMessage(this.#chats, this.#members, actor, messageId);
      if (isDeleted(found.message)) throw new MessageNotFound();
      if (found.seen.closed) throw new ConversationClosed();
      if (!mayReact(actor, ruled(found.seen), found.message)) {
        throw new ChatActionRefused("You may not react to this message.");
      }
      if (!change(found)) return nothingAfterCommit;
      return () => {
        this.#changes.reactionsChanged(found.seen.conversation, messageId);
      };
    });
    afterCommit();
  }
}
