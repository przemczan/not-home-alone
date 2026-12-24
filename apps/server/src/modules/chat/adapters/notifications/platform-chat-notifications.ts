import { CHAT_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { isFamilyWide, type Conversation } from "../../domain/conversation.ts";
import type {
  ChatNotifications,
  ClosedPollNotice,
  PostedMessageNotice,
} from "../../ports/chat-notifications.ts";

// The notification types' names, `chat.<name>` in full, as chat.module.ts declares them.
export const ROOM_MESSAGE = "room-message";
export const PRIVATE_MESSAGE = "private-message";
export const MENTION = "mention";
export const POLL_CLOSED = "poll-closed";
/** The body of a message notification that tells of one message of files alone. */
export const NEW_FILES_BODY_KEY = "notifications.newFiles";

/** The app's path of a conversation, which its notifications open. */
export function conversationPath(conversationId: string): string {
  return `/chat/${conversationId}`;
}

/** Which texts a notification shows: General's, a room's, or a direct message's. */
type NoticeContext = "general" | "room" | "direct";

function contextOf(conversation: Conversation): NoticeContext {
  if (conversation.kind === "general") return "general";
  if (conversation.kind === "direct") return "direct";
  return "room";
}

/**
 * Sends chat's notifications through the platform's notifications port, never with the message's
 * text, so a deleted message leaves no copy and a shared lock screen shows none
 * (docs/chat/decisions/0012-seen-by-unread-and-notifications-as-built.md). A message notification's
 * item is its conversation, so each member has one a conversation, and its push tag
 * `chat:<conversationId>` replaces the older push; a mention's item, and a closed poll's, is its
 * message.
 */
export class PlatformChatNotifications implements ChatNotifications {
  readonly #notifications: ModulePlatform["notifications"];

  constructor(notifications: ModulePlatform["notifications"]) {
    this.#notifications = notifications;
  }

  async messagePosted({
    conversation,
    authorName,
    messageId,
    fileCount,
    plan,
  }: PostedMessageNotice): Promise<void> {
    const type = `${CHAT_MODULE_KEY}.${isFamilyWide(conversation) ? ROOM_MESSAGE : PRIVATE_MESSAGE}`;
    const params = {
      context: contextOf(conversation),
      conversation: conversation.name ?? "",
      author: authorName,
    };
    const messageRecipientIds = plan.messageGroups.flatMap((group) => group.memberIds);
    if (messageRecipientIds.length > 0) {
      this.#withdraw(conversation.id, messageRecipientIds);
    }
    for (const group of plan.messageGroups) {
      // A member for whom it is the one unread message is told of its files, as it has no text to
      // count as a message; one with more unread sees the count as before.
      const ofFiles = fileCount > 0 && group.unreadCount === 1;
      await this.#notifications.notify({
        type,
        recipients: { kind: "members", memberIds: group.memberIds },
        itemId: conversation.id,
        params: { ...params, count: ofFiles ? fileCount : group.unreadCount },
        ...(ofFiles ? { bodyKey: NEW_FILES_BODY_KEY } : {}),
        link: conversationPath(conversation.id),
      });
    }
    if (plan.mentionedIds.length > 0) {
      await this.#notifications.notify({
        type: `${CHAT_MODULE_KEY}.${MENTION}`,
        recipients: { kind: "members", memberIds: plan.mentionedIds },
        itemId: messageId,
        params,
        link: conversationPath(conversation.id),
      });
    }
  }

  async pollClosed({
    conversation,
    messageId,
    closerName,
    recipientIds,
  }: ClosedPollNotice): Promise<void> {
    if (recipientIds.length === 0) return;
    await this.#notifications.notify({
      type: `${CHAT_MODULE_KEY}.${POLL_CLOSED}`,
      recipients: { kind: "members", memberIds: recipientIds },
      itemId: messageId,
      params: {
        context: contextOf(conversation),
        conversation: conversation.name ?? "",
        author: closerName,
      },
      link: conversationPath(conversation.id),
    });
  }

  messagesDeleted(
    conversationId: string,
    notifiedMessageIds: readonly string[],
    readUpMemberIds: readonly string[],
  ): void {
    for (const messageId of notifiedMessageIds) this.#withdraw(messageId);
    if (readUpMemberIds.length > 0) this.#withdraw(conversationId, readUpMemberIds);
  }

  conversationDeleted(conversationId: string, notifiedMessageIds: readonly string[]): void {
    for (const itemId of [conversationId, ...notifiedMessageIds]) this.#withdraw(itemId);
  }

  memberLeft(
    conversationId: string,
    memberId: string,
    notifiedMessageIds: readonly string[],
  ): void {
    for (const itemId of [conversationId, ...notifiedMessageIds]) {
      this.#withdraw(itemId, [memberId]);
    }
  }

  conversationRead(
    conversationId: string,
    memberId: string,
    notifiedMessageIds: readonly string[],
    allRead: boolean,
  ): void {
    const itemIds = allRead ? [conversationId, ...notifiedMessageIds] : notifiedMessageIds;
    if (itemIds.length === 0) return;
    this.#notifications.markRead({ moduleKey: CHAT_MODULE_KEY, itemIds, memberId });
  }

  #withdraw(itemId: string, memberIds?: readonly string[]): void {
    this.#notifications.withdraw({
      moduleKey: CHAT_MODULE_KEY,
      itemId,
      ...(memberIds === undefined ? {} : { memberIds }),
    });
  }
}
