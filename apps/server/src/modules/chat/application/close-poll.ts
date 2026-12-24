import { audienceOf } from "../domain/audience.ts";
import { mayClosePoll } from "../domain/conversation-rules.ts";
import { ChatActionRefused, MessageNotFound } from "../domain/errors.ts";
import { recipientsOf } from "../domain/notification-plan.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatNotifications, ClosedPollNotice } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage } from "./seen-message.ts";

/**
 * Closes a message's poll for good, so it takes no more votes, and notifies the conversation's
 * audience but whoever closed it.
 */
export class ClosePoll {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#clock = dependencies.clock;
  }

  /**
   * One closed already stays as it was, and nobody hears of it. Throws `MessageNotFound` for a
   * message the member doesn't see, that is deleted or has no poll, `ChatActionRefused` for a poll
   * they may not close. Its notifications go once it is committed, and never fail the closing.
   */
  async execute(actor: Actor, messageId: string): Promise<void> {
    const at = this.#clock.now();
    const notice = this.#transactions.run((): ClosedPollNotice | undefined => {
      const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
      // A deleted message keeps no poll.
      if (this.#chats.findPoll(actor.familyId, messageId) === undefined) {
        throw new MessageNotFound();
      }
      if (!mayClosePoll(actor, ruled(seen), message)) {
        throw new ChatActionRefused("You may not close this poll.");
      }
      if (!this.#chats.closePoll(actor.familyId, messageId, actor.memberId, at)) return undefined;
      return {
        conversation: seen.conversation,
        messageId,
        closerName: this.#members.find(actor.memberId)?.displayName ?? "",
        recipientIds: recipientsOf({
          audience: audienceOf(seen.conversation),
          activeMemberIds: this.#members.list().map((member) => member.memberId),
          exceptMemberId: actor.memberId,
        }),
      };
    });
    if (notice === undefined) return;
    this.#changes.pollChanged(notice.conversation, messageId);
    await this.#notifications.pollClosed(notice);
  }
}
