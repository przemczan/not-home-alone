import type { Conversation } from "../domain/conversation.ts";
import type { MessageNotificationPlan } from "../domain/notification-plan.ts";

/** A new message to notify of, as its recipients' notifications show it: never its text. */
export interface PostedMessageNotice {
  readonly conversation: Conversation;
  readonly messageId: string;
  /** The author's display name when the message was sent. */
  readonly authorName: string;
  /** How many files it carries when it has no text, which its notification then tells of; else 0. */
  readonly fileCount: number;
  readonly plan: MessageNotificationPlan;
}

/**
 * The notifications chat sends, takes back and marks read (docs/chat/spec.md#messages). Called after
 * the change has committed; the application decides who gets one, the adapter only sends it, and a
 * failing channel is never the caller's.
 */
export interface ChatNotifications {
  /**
   * Withdraws each message recipient's earlier notification of the conversation, then sends one
   * per group with the group's unread count, and a mention to each member mentioned.
   */
  messagePosted(notice: PostedMessageNotice): Promise<void>;
  /**
   * Withdraws the mentions of the conversation's deleted messages given, for everyone, and its
   * message notification for the members given, whose unread count there is now 0.
   */
  messagesDeleted(
    conversationId: string,
    mentionedMessageIds: readonly string[],
    readUpMemberIds: readonly string[],
  ): void;
  /** Withdraws every notification of the deleted conversation and of its mentioned messages. */
  conversationDeleted(conversationId: string, mentionedMessageIds: readonly string[]): void;
  /** Withdraws the member's notifications of a private room they left, and of their mentions in it. */
  memberLeft(
    conversationId: string,
    memberId: string,
    mentionedMessageIds: readonly string[],
  ): void;
  /**
   * Marks the member's notifications of their mentions read, and of the conversation's messages
   * too when they have read them all.
   */
  conversationRead(
    conversationId: string,
    memberId: string,
    mentionedMessageIds: readonly string[],
    allRead: boolean,
  ): void;
}
