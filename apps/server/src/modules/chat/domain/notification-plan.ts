import type { ConversationAudience } from "./audience.ts";

/** Members with the same unread count in the conversation, who share one message notification. */
export interface MessageNotificationGroup {
  readonly unreadCount: number;
  readonly memberIds: readonly string[];
}

/** Who a new message notifies, and how (docs/chat/decisions/0012-seen-by-unread-and-notifications-as-built.md). */
export interface MessageNotificationPlan {
  /** The members it mentions, who get `chat.mention` for it and not the message type. */
  readonly mentionedIds: readonly string[];
  /** Everyone else who gets the message type, grouped by their unread count. */
  readonly messageGroups: readonly MessageNotificationGroup[];
}

/** What a new message's notifications are planned from. */
export interface MessageNotificationInputs {
  readonly audience: ConversationAudience;
  readonly authorId: string;
  /** The family's members who aren't removed. */
  readonly activeMemberIds: readonly string[];
  /** The members the message mentions, as stored. */
  readonly mentionedIds: readonly string[];
  /** A recipient's unread count in the conversation, the new message included. */
  readonly unreadCountOf: (memberId: string) => number;
}

/**
 * The conversation's audience who aren't removed, but the member who caused the notification. The
 * platform still drops whoever may not see chat.
 */
export function recipientsOf({
  audience,
  activeMemberIds,
  exceptMemberId,
}: {
  readonly audience: ConversationAudience;
  /** The family's members who aren't removed. */
  readonly activeMemberIds: readonly string[];
  readonly exceptMemberId: string;
}): string[] {
  const active = new Set(activeMemberIds);
  const candidates =
    audience.kind === "module"
      ? activeMemberIds
      : audience.memberIds.filter((memberId) => active.has(memberId));
  return [...new Set(candidates)].filter((memberId) => memberId !== exceptMemberId);
}

/**
 * The recipients of a new message: the conversation's audience who aren't removed, but its author.
 * A mentioned member gets the mention only. The platform still drops whoever has chat off, its
 * permission none or the type off, and applies quiet hours.
 */
export function planMessageNotifications(
  inputs: MessageNotificationInputs,
): MessageNotificationPlan {
  const recipients = recipientsOf({ ...inputs, exceptMemberId: inputs.authorId });
  const mentioned = new Set(inputs.mentionedIds);
  const groups = new Map<number, string[]>();
  for (const memberId of recipients.filter((each) => !mentioned.has(each))) {
    const unreadCount = inputs.unreadCountOf(memberId);
    groups.set(unreadCount, [...(groups.get(unreadCount) ?? []), memberId]);
  }
  return {
    mentionedIds: recipients.filter((memberId) => mentioned.has(memberId)),
    messageGroups: [...groups].map(([unreadCount, memberIds]) => ({ unreadCount, memberIds })),
  };
}
