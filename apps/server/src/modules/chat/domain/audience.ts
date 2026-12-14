import { isFamilyWide, type Conversation } from "./conversation.ts";

/**
 * Who hears of a change in a conversation: everyone with view for General and a family room, its
 * members only for a private room or direct message. The platform's filter still drops a member
 * whose permission is none (docs/live-updates/spec.md#who-gets-an-event).
 */
export type ConversationAudience =
  { readonly kind: "module" } | { readonly kind: "members"; readonly memberIds: readonly string[] };

/** The audience of every chat event about the conversation, from it as it is then. */
export function audienceOf(
  conversation: Pick<Conversation, "kind" | "memberIds">,
): ConversationAudience {
  if (isFamilyWide(conversation)) return { kind: "module" };
  return { kind: "members", memberIds: conversation.memberIds };
}
