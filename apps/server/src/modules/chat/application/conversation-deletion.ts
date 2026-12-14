import type { Conversation } from "../domain/conversation.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { AfterCommit } from "./after-commit.ts";

/**
 * The one place a conversation is deleted, with its messages and memberships: by its creator, a
 * Parent or an admin, by its last member leaving, or by the removal of a private room's last member.
 */
export class ConversationDeletion {
  readonly #chats: ChatRepository;
  readonly #changes: ChatChanges;

  constructor(dependencies: { readonly chats: ChatRepository; readonly changes: ChatChanges }) {
    this.#chats = dependencies.chats;
    this.#changes = dependencies.changes;
  }

  /**
   * Deletes it in the caller's transaction, and answers what to do once it commits: tell whoever
   * saw it, its audience as it was before the delete.
   */
  delete(conversation: Conversation): AfterCommit {
    this.#chats.deleteConversation(conversation.familyId, conversation.id);
    return () => {
      this.#changes.conversationHidden(conversation);
    };
  }
}
