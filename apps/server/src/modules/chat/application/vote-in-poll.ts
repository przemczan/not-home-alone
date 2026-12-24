import { mayVote } from "../domain/conversation-rules.ts";
import {
  ChatActionRefused,
  ConversationClosed,
  MessageNotFound,
  PollClosed,
} from "../domain/errors.ts";
import { chosenOptionIds } from "../domain/poll.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { nothingAfterCommit, type AfterCommit } from "./after-commit.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage } from "./seen-message.ts";

/** Sets the member's whole vote in a message's poll, in place of any they gave. */
export class VoteInPoll {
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
   * Votes for exactly `optionIds`, none taking the vote back. The same vote again changes nothing,
   * and nobody hears of it. Throws `MessageNotFound` for a message the member doesn't see, that is
   * deleted or has no poll, `ConversationClosed` in a closed direct message, `PollClosed` once the
   * poll is closed, `InvalidVote` for options the poll doesn't take.
   */
  execute(actor: Actor, messageId: string, optionIds: readonly string[]): void {
    const at = this.#clock.now();
    const afterCommit = this.#transactions.run((): AfterCommit => {
      const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
      // A deleted message keeps no poll.
      const poll = this.#chats.findPoll(actor.familyId, messageId);
      if (poll === undefined) throw new MessageNotFound();
      if (seen.closed) throw new ConversationClosed();
      if (!mayVote(actor, ruled(seen), message)) {
        throw new ChatActionRefused("You may not vote in this poll.");
      }
      if (poll.closed !== null) throw new PollClosed();
      const changed = this.#chats.replaceVote({
        familyId: actor.familyId,
        conversationId: message.conversationId,
        messageId,
        memberId: actor.memberId,
        optionIds: chosenOptionIds(poll, optionIds),
        at,
      });
      if (!changed) return nothingAfterCommit;
      return () => {
        this.#changes.pollChanged(seen.conversation, messageId);
      };
    });
    afterCommit();
  }
}
