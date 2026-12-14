import { isFamilyWide, type Conversation } from "../domain/conversation.ts";
import { isDeleted, type Message } from "../domain/message.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { FileRemoval } from "../ports/chat-files.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import { nothingAfterCommit, type AfterCommit } from "./after-commit.ts";
import type { ConversationReadings } from "./conversation-reading.ts";

/**
 * The one place a message is deleted: its text goes and it shows as Message deleted
 * (docs/chat/decisions/0007-edit-and-delete.md), with its mentions, reactions, pin and files, whose
 * bytes leave the disk once it commits, unless a snapshot holds them. A reply to it
 * keeps pointing at it, and quotes it as deleted. Its mentions' notifications go with it, and so
 * does the conversation's message notification of each member left with nothing unread there.
 */
export class MessageDeletion {
  readonly #chats: ChatRepository;
  readonly #members: Pick<Members, "find" | "list">;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #readings: ConversationReadings;
  readonly #files: FileRemoval;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Pick<Members, "find" | "list">;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly readings: ConversationReadings;
    readonly files: FileRemoval;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#readings = dependencies.readings;
    this.#files = dependencies.files;
  }

  /**
   * Deletes it in the caller's transaction, and answers what to do once it commits. A message
   * deleted already stays as it is, and nobody hears of it again.
   */
  delete(conversation: Conversation, message: Message, deletedBy: string, at: Date): AfterCommit {
    if (isDeleted(message)) return nothingAfterCommit;
    // Read before the delete, which takes the file rows with it.
    const fileIds = this.#chats.fileIdsOfMessages(message.familyId, { messageIds: [message.id] });
    const { unpinned } = this.#chats.deleteMessage(message.familyId, message.id, deletedBy, at);
    this.#files.remove(message.familyId, fileIds);
    const readUpMemberIds = this.#audienceIds(conversation).filter(
      (memberId) => this.#readings.unreadCountOf(memberId, conversation) === 0,
    );
    return () => {
      if (fileIds.length > 0) this.#files.unlinkRemoved();
      this.#changes.messageDeleted(conversation, message.id);
      if (unpinned) this.#changes.pinsChanged(conversation, message.id);
      this.#notifications.messageDeleted(conversation.id, message.id, readUpMemberIds);
    };
  }

  /** The members who may have a message notification of the conversation: its audience now. */
  #audienceIds(conversation: Conversation): string[] {
    if (isFamilyWide(conversation)) return this.#members.list().map((member) => member.memberId);
    return conversation.memberIds.filter((memberId) => this.#members.find(memberId) !== undefined);
  }
}
