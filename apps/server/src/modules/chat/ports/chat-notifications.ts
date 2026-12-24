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

/** A poll closed to notify of: never its question. */
export interface ClosedPollNotice {
  readonly conversation: Conversation;
  /** The poll's message. */
  readonly messageId: string;
  /** The display name of the member who closed it, at the time. */
  readonly closerName: string;
  readonly recipientIds: readonly string[];
}

/**
 * The notifications chat sends, takes back and marks read (docs/chat/spec.md#messages). Called
 * after the change has committed; the application decides who gets one, the adapter only sends it,
 * and a failing channel is never the caller's. A mention's notification and a closed poll's are of
 * their message, which the calls below name among the notified messages; a new message's is of its
 * conversation.
 */
export interface ChatNotifications {
  /**
   * Withdraws each message recipient's earlier notification of the conversation, then sends one
   * per group with the group's unread count, and a mention to each member mentioned.
   */
  messagePosted(notice: PostedMessageNotice): Promise<void>;
  /** Tells each recipient that the poll was closed. */
  pollClosed(notice: ClosedPollNotice): Promise<void>;
  /**
   * Withdraws the notifications of the conversation's deleted messages given, for everyone, and its
   * message notification for the members given, whose unread count there is now 0.
   */
  messagesDeleted(
    conversationId: string,
    notifiedMessageIds: readonly string[],
    readUpMemberIds: readonly string[],
  ): void;
  /** Withdraws every notification of the deleted conversation and of its notified messages. */
  conversationDeleted(conversationId: string, notifiedMessageIds: readonly string[]): void;
  /** Withdraws the member's notifications of a private room they left, and of its messages given. */
  memberLeft(conversationId: string, memberId: string, notifiedMessageIds: readonly string[]): void;
  /**
   * Marks the member's notifications of the messages given read, and of the conversation too when
   * they have read all its messages.
   */
  conversationRead(
    conversationId: string,
    memberId: string,
    notifiedMessageIds: readonly string[],
    allRead: boolean,
  ): void;
}
