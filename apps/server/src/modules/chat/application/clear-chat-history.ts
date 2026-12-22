import type { Conversation } from "../domain/conversation.ts";
import { mayClearHistory } from "../domain/conversation-rules.ts";
import { ChatActionRefused } from "../domain/errors.ts";
import { oldBefore, type ClearingSize, type HistoryClearing } from "../domain/history-clearing.ts";
import type { ChatAudit, RequestOrigin } from "../ports/chat-audit.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { FileRemoval } from "../ports/chat-files.ts";
import type { ChatRepository, OldMessages } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { AfterCommit } from "./after-commit.ts";
import type { ConversationDeletion } from "./conversation-deletion.ts";
import { byConversation, type MessageDeletion } from "./message-deletion.ts";

/**
 * Clears chat history from every conversation of the family, private rooms and direct messages
 * included, an admin's (docs/chat/spec.md#clearing-chat-history): measured first, to show before
 * clearing, then cleared in one transaction, which the audit log records. Messages go as
 * {@link MessageDeletion} deletes them and conversations as {@link ConversationDeletion} does, so
 * their files, live events and notifications go as for a member's delete.
 */
export class ClearChatHistory {
  readonly #chats: ChatRepository;
  readonly #transactions: TransactionRunner;
  readonly #messageDeletion: Pick<MessageDeletion, "deleteAll">;
  readonly #conversationDeletion: Pick<ConversationDeletion, "delete">;
  readonly #changes: ChatChanges;
  readonly #files: FileRemoval;
  readonly #audit: ChatAudit;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly transactions: TransactionRunner;
    readonly messageDeletion: Pick<MessageDeletion, "deleteAll">;
    readonly conversationDeletion: Pick<ConversationDeletion, "delete">;
    readonly changes: ChatChanges;
    readonly files: FileRemoval;
    readonly audit: ChatAudit;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#transactions = dependencies.transactions;
    this.#messageDeletion = dependencies.messageDeletion;
    this.#conversationDeletion = dependencies.conversationDeletion;
    this.#changes = dependencies.changes;
    this.#files = dependencies.files;
    this.#audit = dependencies.audit;
    this.#clock = dependencies.clock;
  }

  /** What clearing would take now, changing nothing. Throws `ChatActionRefused` for a non-admin. */
  measure(actor: Actor, clearing: HistoryClearing): ClearingSize {
    refuseUnlessAllowed(actor);
    const old = { postedBefore: oldBefore(this.#clock.now()) };
    return this.#transactions.run(() => this.#sizeOf(actor.familyId, clearing, old));
  }

  /**
   * Clears it, and answers what it took: measured in the same transaction, so the same as what
   * went. Throws `ChatActionRefused` for a non-admin.
   */
  execute(actor: Actor, clearing: HistoryClearing, origin: RequestOrigin): ClearingSize {
    refuseUnlessAllowed(actor);
    const at = this.#clock.now();
    const old = { postedBefore: oldBefore(at) };
    const clearedWithin = this.#transactions.run(() => {
      const size = this.#sizeOf(actor.familyId, clearing, old);
      const afterCommit = this.#clear(actor, clearing, old, at);
      this.#audit.historyCleared({ adminId: actor.memberId, clearing, size, origin });
      return { size, afterCommit };
    });
    clearedWithin.afterCommit();
    return clearedWithin.size;
  }

  #sizeOf(familyId: string, clearing: HistoryClearing, old: OldMessages): ClearingSize {
    if (clearing === "everything") {
      return {
        conversationCount: this.#chats.listAll(familyId).length,
        messageCount: this.#chats.countMessages(familyId, { wholeFamily: true }),
        ...this.#chats.filesSize(familyId, { wholeFamily: true }),
      };
    }
    // Old files take only the messages left with nothing to show.
    const deleted = clearing === "old-files" ? { ...old, filesAlone: true as const } : old;
    return {
      conversationCount: 0,
      messageCount: this.#chats.countMessages(familyId, deleted),
      ...this.#chats.filesSize(familyId, old),
    };
  }

  #clear(actor: Actor, clearing: HistoryClearing, old: OldMessages, at: Date): AfterCommit {
    const { familyId, memberId } = actor;
    const conversations = this.#chats.listAll(familyId);
    if (clearing === "old-messages") {
      return this.#messageDeletion.deleteAll(familyId, conversations, old, memberId, at);
    }
    if (clearing === "old-files") {
      return this.#clearOldFiles(familyId, conversations, old, memberId, at);
    }
    const deletions = conversations.map((conversation) =>
      this.#conversationDeletion.delete(conversation),
    );
    return () => {
      for (const afterDeletion of deletions) afterDeletion();
    };
  }

  /**
   * Deletes the old messages of files alone, which would be left with nothing to show, then takes
   * the files of the others, which keep their text or link. Each conversation hears one message
   * edited, its newest changed, as any message's event has screens fetch its messages again.
   */
  #clearOldFiles(
    familyId: string,
    conversations: readonly Conversation[],
    old: OldMessages,
    deletedBy: string,
    at: Date,
  ): AfterCommit {
    const afterDeletion = this.#messageDeletion.deleteAll(
      familyId,
      conversations,
      { ...old, filesAlone: true },
      deletedBy,
      at,
    );
    // Read before the rows go, as a delete's are.
    const fileIds = this.#chats.fileIdsOfMessages(familyId, old);
    const changed = byConversation(conversations, this.#chats.removeFiles(familyId, old));
    this.#files.remove(familyId, fileIds);
    return () => {
      afterDeletion();
      if (fileIds.length > 0) this.#files.unlinkRemoved();
      for (const { conversation, newest } of changed) {
        this.#changes.messageEdited(conversation, newest.id);
      }
    };
  }
}

function refuseUnlessAllowed(actor: Actor): void {
  if (!mayClearHistory(actor)) {
    throw new ChatActionRefused("Only an admin may clear chat history.");
  }
}
