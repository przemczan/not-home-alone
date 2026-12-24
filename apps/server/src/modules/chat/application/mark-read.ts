import { MessageNotFound } from "../domain/errors.ts";
import { movesForward, type MessagePlace } from "../domain/read-position.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { AfterCommit } from "./after-commit.ts";
import type { ConversationReadings } from "./conversation-reading.ts";
import { seenBy } from "./seen-conversation.ts";

/** The caller's read position in a conversation once they marked it read. */
export interface MarkedRead {
  readonly lastReadMessageId: string;
  readonly unreadCount: number;
}

/**
 * Moves the caller's own read position forward to a message, which marks their chat notifications
 * of what they read as read. Anyone who sees the conversation may, even with view and in a closed
 * direct message.
 */
export class MarkRead {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #readings: ConversationReadings;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly readings: ConversationReadings;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#readings = dependencies.readings;
    this.#clock = dependencies.clock;
  }

  /**
   * A message at or before the caller's position doesn't move it, but still marks read their
   * notifications of what they had read, as a poll may be closed later than that. Throws
   * `ConversationNotFound` for a conversation they don't see, `MessageNotFound` for a message not
   * in it; a deleted one may be read.
   */
  execute(actor: Actor, conversationId: string, messageId: string): MarkedRead {
    const at = this.#clock.now();
    const { marked, afterCommit } = this.#transactions.run(() => {
      const { conversation } = seenBy(
        this.#chats.find(actor.familyId, conversationId),
        actor,
        this.#members,
      );
      const message = this.#chats.findMessage(actor.familyId, messageId);
      if (message === undefined || message.conversationId !== conversationId) {
        throw new MessageNotFound();
      }
      const before = this.#chats.findReadPosition(actor.familyId, conversationId, actor.memberId);
      const moved = movesForward(before, message);
      if (moved) {
        this.#chats.saveReadPosition({
          familyId: actor.familyId,
          conversationId,
          memberId: actor.memberId,
          messageId: message.id,
          messageCreatedAt: message.createdAt,
          updatedAt: at,
        });
      }
      const reading = this.#readings.of(actor.memberId, conversation);
      const lastReadMessageId = reading.lastReadMessageId ?? message.id;
      const readUpTo: MessagePlace =
        moved || before === undefined
          ? message
          : { id: before.messageId, createdAt: before.messageCreatedAt };
      const notifiedMessageIds = this.#chats.listNotifiedMessageIds(
        actor.familyId,
        conversationId,
        { memberId: actor.memberId, upTo: readUpTo },
      );
      const told: AfterCommit = () => {
        if (moved) this.#changes.readPositionChanged(conversation, actor.memberId);
        this.#notifications.conversationRead(
          conversationId,
          actor.memberId,
          notifiedMessageIds,
          reading.unreadCount === 0,
        );
      };
      return { marked: { lastReadMessageId, unreadCount: reading.unreadCount }, afterCommit: told };
    });
    afterCommit();
    return marked;
  }
}
