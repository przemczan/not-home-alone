import { mayEditMessage } from "../domain/conversation-rules.ts";
import { ChatActionRefused, MessageNotFound } from "../domain/errors.ts";
import { mentionIdsOf } from "../domain/mentions.ts";
import { isDeleted } from "../domain/message.ts";
import { editedText } from "../domain/message-content.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { ruled } from "./seen-conversation.ts";
import { seenMessage } from "./seen-message.ts";
import { showMessage, type ShownSeenMessage } from "./shown-message.ts";

/**
 * Changes a message's text, which marks it edited: by its author, in a closed conversation too;
 * never a poll. Its mentions are worked out again from the new text; what it replies to and its
 * files stay, so only a message with files may have its text cleared.
 */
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
   * for another member's or a poll, `InvalidChatInput` for text the rules refuse,
   * `InvalidMessageContent` for text cleared on a message without files or a link. Its files and
   * link never change. `mentionedIds` are the ids the new text's tokens name, as for a post.
   */
  execute(
    actor: Actor,
    messageId: string,
    text: string,
    mentionedIds: readonly string[],
  ): ShownSeenMessage {
    const at = this.#clock.now();
    const edited = this.#transactions.run((): ShownSeenMessage => {
      const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
      if (isDeleted(message)) throw new MessageNotFound();
      const poll = this.#chats.findPoll(actor.familyId, messageId) ?? null;
      if (!mayEditMessage(actor, ruled(seen), { ...message, poll })) {
        throw new ChatActionRefused("Only its author may edit a message, and nobody a poll.");
      }
      const fileIds = this.#chats.fileIdsOfMessages(actor.familyId, {
        messageIds: [messageId],
      });
      const trimmed = editedText(text, fileIds.length > 0 || message.link !== null);
      this.#chats.editMessage(actor.familyId, messageId, trimmed, at);
      const mentionIds = mentionIdsOf(mentionedIds, {
        authorId: message.authorId,
        conversation: seen.conversation,
        isActiveMember: (memberId) => this.#members.find(memberId) !== undefined,
      });
      this.#chats.replaceMentions(actor.familyId, message.conversationId, messageId, mentionIds);
      return {
        seen,
        message: showMessage(this.#chats, actor.familyId, {
          ...message,
          text: trimmed,
          editedAt: at,
        }),
      };
    });
    this.#changes.messageEdited(edited.seen.conversation, messageId);
    return edited;
  }
}
