import type { Conversation } from "../domain/conversation.ts";
import { mayAddMembers } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { pickedMembers } from "./picked-members.ts";
import { ruled, seenBy, type SeenConversation } from "./seen-conversation.ts";

/** Adds members to a private room the member is in. */
export class AddMembers {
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
   * Adds those not in it yet; one already in stays as they were, and nobody hears of it. Throws
   * `ConversationNotFound` for one the member doesn't see, `ChatActionRefused` for any kind but a
   * private room, `MemberNotFound` for a member picked who is removed or unknown.
   */
  execute(actor: Actor, conversationId: string, memberIds: readonly string[]): SeenConversation {
    const at = this.#clock.now();
    const { seen, added } = this.#transactions.run(() => {
      const found = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
      if (!mayAddMembers(actor, ruled(found))) {
        throw new ChatActionRefused("You may not add members to this conversation.");
      }
      const { conversation } = found;
      const newMembers = pickedMembers(memberIds, this.#members).filter(
        (memberId) => !conversation.memberIds.includes(memberId),
      );
      if (newMembers.length === 0) return { seen: found, added: newMembers };
      this.#chats.addMembers(actor.familyId, conversationId, newMembers, actor.memberId, at);
      const grown: Conversation = {
        ...conversation,
        memberIds: [...conversation.memberIds, ...newMembers],
        updatedAt: at,
      };
      return { seen: { ...found, conversation: grown }, added: newMembers };
    });
    if (added.length > 0) {
      this.#changes.conversationShown(seen.conversation, added);
      this.#changes.conversationChanged(seen.conversation, added);
    }
    return seen;
  }
}
