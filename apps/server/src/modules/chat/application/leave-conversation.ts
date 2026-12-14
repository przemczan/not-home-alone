import type { Conversation } from "../domain/conversation.ts";
import { mayLeave } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { AfterCommit } from "./after-commit.ts";
import type { ConversationDeletion } from "./conversation-deletion.ts";
import { ruled, seenBy } from "./seen-conversation.ts";

/**
 * Takes the member out of a private room, with their read position and notifications of it; the
 * last one out deletes it, with its messages.
 */
export class LeaveConversation {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #conversationDeletion: ConversationDeletion;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly conversationDeletion: ConversationDeletion;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#conversationDeletion = dependencies.conversationDeletion;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ChatActionRefused` for any kind
   * but a private room.
   */
  execute(actor: Actor, conversationId: string): void {
    const at = this.#clock.now();
    const afterCommit = this.#transactions.run((): AfterCommit => {
      const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
      if (!mayLeave(actor, ruled(seen))) {
        throw new ChatActionRefused("You may not leave this conversation.");
      }
      const { conversation } = seen;
      const rest = conversation.memberIds.filter((memberId) => memberId !== actor.memberId);
      // The last one out: its audience was them alone, who hear it hidden.
      if (rest.length === 0) return this.#conversationDeletion.delete(conversation);
      const mentionedMessageIds = this.#chats.listMentionedMessageIds(
        actor.familyId,
        conversationId,
        { memberId: actor.memberId },
      );
      this.#chats.removeMember(actor.familyId, conversationId, actor.memberId, at);
      const left: Conversation = { ...conversation, memberIds: rest, updatedAt: at };
      return () => {
        this.#changes.conversationHidden(conversation, [actor.memberId]);
        this.#changes.conversationChanged(left);
        this.#notifications.memberLeft(conversationId, actor.memberId, mentionedMessageIds);
      };
    });
    afterCommit();
  }
}
