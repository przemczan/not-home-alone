import type { ChatActor, ChatPermission } from "../domain/conversation-rules.ts";

/** A member of the family as chat needs them: never a removed one. */
export interface ChatMember {
  readonly memberId: string;
}

/** The family's members and their permission on chat, which the platform's members port answers. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): ChatMember | undefined;
  /** The member's permission on chat now. */
  permissionOf(member: Omit<ChatActor, "permission">): ChatPermission;
}
