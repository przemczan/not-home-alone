import type { Conversation } from "../domain/conversation.ts";
import { isDeleted, type Message } from "../domain/message.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import { nothingAfterCommit, type AfterCommit } from "./after-commit.ts";

/**
 * The one place a message is deleted: its text goes and it shows as Message deleted
 * (docs/chat/decisions/0007-edit-and-delete.md).
 */
export class MessageDeletion {
  readonly #chats: ChatRepository;
  readonly #changes: ChatChanges;

  constructor(dependencies: { readonly chats: ChatRepository; readonly changes: ChatChanges }) {
    this.#chats = dependencies.chats;
    this.#changes = dependencies.changes;
  }

  /**
   * Deletes it in the caller's transaction, and answers what to do once it commits. A message
   * deleted already stays as it is, and nobody hears of it again.
   */
  delete(conversation: Conversation, message: Message, deletedBy: string, at: Date): AfterCommit {
    if (isDeleted(message)) return nothingAfterCommit;
    this.#chats.deleteMessage(message.familyId, message.id, deletedBy, at);
    return () => {
      this.#changes.messageDeleted(conversation, message.id);
    };
  }
}
