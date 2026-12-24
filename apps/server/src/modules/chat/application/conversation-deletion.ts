import type { Conversation } from "../domain/conversation.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { FileRemoval } from "../ports/chat-files.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { AfterCommit } from "./after-commit.ts";

/**
 * The one place a conversation is deleted, with its messages and memberships: by its creator, a
 * Parent or an admin, by its last member leaving, or by the removal of a private room's last
 * member. Its read positions go with it, every notification of it, its mentions and its closed
 * polls, and its messages' files, whose bytes leave the disk once it commits, unless a snapshot
 * holds them.
 */
export class ConversationDeletion {
  readonly #chats: ChatRepository;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #files: FileRemoval;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly files: FileRemoval;
  }) {
    this.#chats = dependencies.chats;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#files = dependencies.files;
  }

  /**
   * Deletes it in the caller's transaction, and answers what to do once it commits: tell whoever
   * saw it, its audience as it was before the delete.
   */
  delete(conversation: Conversation): AfterCommit {
    // Read before the delete, which takes the mentions, polls and file rows with it.
    const notifiedMessageIds = this.#chats.listNotifiedMessageIds(
      conversation.familyId,
      conversation.id,
    );
    const fileIds = this.#chats.fileIdsOfMessages(conversation.familyId, {
      conversationId: conversation.id,
    });
    this.#chats.deleteConversation(conversation.familyId, conversation.id);
    this.#files.remove(conversation.familyId, fileIds);
    return () => {
      if (fileIds.length > 0) this.#files.unlinkRemoved();
      this.#changes.conversationHidden(conversation);
      this.#notifications.conversationDeleted(conversation.id, notifiedMessageIds);
    };
  }
}
