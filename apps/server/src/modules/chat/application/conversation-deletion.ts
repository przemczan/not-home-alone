import type { Conversation } from "../domain/conversation.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { AfterCommit } from "./after-commit.ts";

/**
 * The one place a conversation is deleted, with its messages and memberships: by its creator, a
 * Parent or an admin, by its last member leaving, or by the removal of a private room's last member.
 * Its read positions go with it, and every notification of it and of its mentions.
 */
export class ConversationDeletion {
  readonly #chats: ChatRepository;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
  }) {
    this.#chats = dependencies.chats;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
  }

  /**
   * Deletes it in the caller's transaction, and answers what to do once it commits: tell whoever
   * saw it, its audience as it was before the delete.
   */
  delete(conversation: Conversation): AfterCommit {
    // Read before the delete, which takes the mentions with it.
    const mentionedMessageIds = this.#chats.listMentionedMessageIds(
      conversation.familyId,
      conversation.id,
    );
    this.#chats.deleteConversation(conversation.familyId, conversation.id);
    return () => {
      this.#changes.conversationHidden(conversation);
      this.#notifications.conversationDeleted(conversation.id, mentionedMessageIds);
    };
  }
}
