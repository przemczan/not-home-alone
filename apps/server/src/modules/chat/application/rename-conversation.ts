import { mayRename } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import { roomName } from "../domain/message-text.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { ruled, seenBy, type SeenConversation } from "./seen-conversation.ts";

/** Renames a family room, or a private room by its creator. */
export class RenameConversation {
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
   * Throws `ConversationNotFound` for one the member doesn't see, `ChatActionRefused` for one they
   * may not rename, `InvalidChatInput` for a name the rules refuse.
   */
  execute(actor: Actor, conversationId: string, name: string): SeenConversation {
    const newName = roomName(name);
    const at = this.#clock.now();
    const renamed = this.#transactions.run(() => {
      const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
      if (!mayRename(actor, ruled(seen))) {
        throw new ChatActionRefused("You may not rename this conversation.");
      }
      this.#chats.rename(actor.familyId, conversationId, newName, at);
      return { ...seen, conversation: { ...seen.conversation, name: newName, updatedAt: at } };
    });
    this.#changes.conversationChanged(renamed.conversation);
    return renamed;
  }
}
