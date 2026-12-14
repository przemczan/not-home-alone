import type { ChatActor, ChatPermission } from "../domain/conversation-rules.ts";

/** A member of the family as chat needs them: never a removed one. */
export interface ChatMember {
  readonly memberId: string;
  readonly displayName: string;
  /** When they joined the family, before which no message is unread for them. */
  readonly joinedAt: Date;
}

/** The family's members and their permission on chat, which the platform's members port answers. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): ChatMember | undefined;
  /** Every member of the family who isn't removed, in no particular order. */
  list(): readonly ChatMember[];
  /** The member's permission on chat now. */
  permissionOf(member: Omit<ChatActor, "permission">): ChatPermission;
}
