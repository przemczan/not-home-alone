import { mayEditMessage } from "../domain/conversation-rules.ts";
import { ChatActionRefused, MessageNotFound } from "../domain/errors.ts";
import { isDeleted } from "../domain/message.ts";
import { messageText } from "../domain/message-text.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage, type SeenMessage } from "./seen-message.ts";

/** Changes a message's text, which marks it edited: by its author, in a closed conversation too. */
export class EditMessage {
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
   * Throws `MessageNotFound` for one the member doesn't see or that is deleted, `ChatActionRefused`
   * for another member's, `InvalidChatInput` for text the rules refuse.
   */
  execute(actor: Actor, messageId: string, text: string): SeenMessage {
    const trimmed = messageText(text);
    const at = this.#clock.now();
    const edited = this.#transactions.run((): SeenMessage => {
      const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
      if (isDeleted(message)) throw new MessageNotFound();
      if (!mayEditMessage(actor, ruled(seen), message)) {
        throw new ChatActionRefused("Only its author may edit a message.");
      }
      this.#chats.editMessage(actor.familyId, messageId, trimmed, at);
      return { seen, message: { ...message, text: trimmed, editedAt: at } };
    });
    this.#changes.messageEdited(edited.seen.conversation, messageId);
    return edited;
  }
}
