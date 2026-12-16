import type { LastMessage } from "./last-message.ts";

/** The kinds of conversation (docs/chat/decisions/0001-direct-messages-and-private-rooms.md). */
export type ConversationKind = "general" | "family-room" | "private-room" | "direct";

/** A conversation of the family (docs/chat/spec.md#conversations). */
export interface Conversation {
  readonly id: string;
  readonly familyId: string;
  readonly kind: ConversationKind;
  /** A room's name; null for General and a direct message. */
  readonly name: string | null;
  /** The member who made it; null for General. */
  readonly createdBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly lastMessageAt: Date | null;
  /** Its newest message that isn't deleted, as read; null while none is left. */
  readonly lastMessage: LastMessage | null;
  /**
   * A private room's or direct message's members; empty for General and family rooms, which have
   * no memberships. A direct message keeps a removed member, which closes it.
   */
  readonly memberIds: readonly string[];
  /** How many of its messages are pinned, as read; a conversation made now has none. */
  readonly pinnedCount: number;
}

/** Whether everyone with view sees the conversation, so it has no memberships. */
export function isFamilyWide(conversation: Pick<Conversation, "kind">): boolean {
  return conversation.kind === "general" || conversation.kind === "family-room";
}

/** Whether the conversation has memberships: a private room or a direct message. */
export function hasMembers(conversation: Pick<Conversation, "kind">): boolean {
  return !isFamilyWide(conversation);
}

/** The key that makes a pair's direct message unique: both member ids, sorted, joined with `:`. */
export function directKeyOf(memberId: string, otherMemberId: string): string {
  return [memberId, otherMemberId].toSorted().join(":");
}

/** Whether the member was removed from the family, so is no longer in the members port. */
export type IsActiveMember = (memberId: string) => boolean;

/**
 * Whether the conversation takes no new messages: a direct message whose other member was removed
 * (docs/chat/decisions/0010-conversations-and-messages-as-built.md).
 */
export function isClosed(
  conversation: Pick<Conversation, "kind" | "memberIds">,
  isActiveMember: IsActiveMember,
): boolean {
  return (
    conversation.kind === "direct" &&
    conversation.memberIds.some((memberId) => !isActiveMember(memberId))
  );
}

/**
 * The conversations in the order the list shows them: General first, then by their latest message,
 * or when they were made, newest first.
 */
export function listOrder(left: Conversation, right: Conversation): number {
  if (left.kind === "general") return -1;
  if (right.kind === "general") return 1;
  const activity = (conversation: Conversation) =>
    (conversation.lastMessageAt ?? conversation.createdAt).getTime();
  return activity(right) - activity(left) || left.id.localeCompare(right.id);
}
