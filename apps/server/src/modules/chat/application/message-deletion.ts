import { isFamilyWide, type Conversation } from "../domain/conversation.ts";
import { isDeleted, type Message } from "../domain/message.ts";
import { isAfter } from "../domain/read-position.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { FileRemoval } from "../ports/chat-files.ts";
import type { ChatNotifications } from "../ports/chat-notifications.ts";
import type { ChangedMessage, ChatRepository, MessagesOf } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import { nothingAfterCommit, type AfterCommit } from "./after-commit.ts";
import type { ConversationReadings } from "./conversation-reading.ts";

/**
 * The one place a message is deleted: its text goes and it shows as Message deleted
 * (docs/chat/decisions/0007-edit-and-delete.md), with its mentions, reactions, pin, poll and files,
 * whose bytes leave the disk once it commits, unless a snapshot holds them. A reply to it keeps
 * pointing at it, and quotes it as deleted. The notifications of its mentions and of its poll's
 * closing go with it, and so does the conversation's message notification of each member left with
 * nothing unread there.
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
    return this.deleteAll(
      message.familyId,
      [conversation],
      { messageIds: [message.id] },
      deletedBy,
      at,
    );
  }

  /**
   * Deletes each of the messages not deleted yet as {@link delete} does, in the caller's
   * transaction, such as when an admin clears chat history: by set, so tens of thousands take a few
   * queries, and each conversation's members left with nothing unread are found once, not once a
   * message. `conversations` holds every conversation the messages are in. Each conversation hears
   * one message deleted, its newest, as any message's event has screens fetch its messages again.
   */
  deleteAll(
    familyId: string,
    conversations: readonly Conversation[],
    messages: MessagesOf,
    deletedBy: string,
    at: Date,
  ): AfterCommit {
    // Read before the delete, which takes the file rows with it.
    const fileIds = this.#chats.fileIdsOfMessages(familyId, messages);
    const { deleted, ...taken } = this.#chats.deleteMessages(familyId, messages, deletedBy, at);
    this.#files.remove(familyId, fileIds);
    const notified = new Set(taken.notifiedIds);
    const unpinned = new Set(taken.unpinnedIds);
    const told = byConversation(conversations, deleted).map(
      ({ conversation, changed, newest }) => ({
        conversation,
        newestId: newest.id,
        unpinnedId: changed.find((message) => unpinned.has(message.id))?.id,
        notifiedIds: changed.filter((message) => notified.has(message.id)).map(({ id }) => id),
        // Read after the delete, which leaves them fewer unread.
        readUpMemberIds: this.#audienceIds(conversation).filter(
          (memberId) => this.#readings.unreadCountOf(memberId, conversation) === 0,
        ),
      }),
    );
    return () => {
      if (fileIds.length > 0) this.#files.unlinkRemoved();
      for (const { conversation, newestId, unpinnedId, notifiedIds, readUpMemberIds } of told) {
        this.#changes.messageDeleted(conversation, newestId);
        if (unpinnedId !== undefined) this.#changes.pinsChanged(conversation, unpinnedId);
        this.#notifications.messagesDeleted(conversation.id, notifiedIds, readUpMemberIds);
      }
    };
  }

  /** The members who may have a message notification of the conversation: its audience now. */
  #audienceIds(conversation: Conversation): string[] {
    if (isFamilyWide(conversation)) return this.#members.list().map((member) => member.memberId);
    return conversation.memberIds.filter((memberId) => this.#members.find(memberId) !== undefined);
  }
}

/** The messages a change took or changed in one conversation, and the newest of them. */
export interface ChangedInConversation {
  readonly conversation: Conversation;
  readonly changed: readonly ChangedMessage[];
  readonly newest: ChangedMessage;
}

/**
 * The messages grouped by their conversation, of those given, which hold every one the messages
 * are in; a conversation none of them is in is left out.
 */
export function byConversation(
  conversations: readonly Conversation[],
  messages: readonly ChangedMessage[],
): ChangedInConversation[] {
  const groups = new Map<string, ChangedMessage[]>();
  for (const message of messages) {
    const group = groups.get(message.conversationId) ?? [];
    group.push(message);
    groups.set(message.conversationId, group);
  }
  return [...groups].map(([conversationId, changed]) => {
    const conversation = conversations.find((each) => each.id === conversationId);
    if (conversation === undefined)
      throw new Error("A changed message's conversation was not given");
    const newest = changed.reduce((latest, each) => (isAfter(each, latest) ? each : latest));
    return { conversation, changed, newest };
  });
}
