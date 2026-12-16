import type { ChatActor } from "../domain/conversation-rules.ts";
import type { MessageLink } from "../domain/message.ts";

/**
 * Other modules' items a message links to, as a member sees them now, which the platform's link
 * resolver answers: chat never imports the module it links to
 * (docs/modules/decisions/0008-links-between-modules.md). It reads through the shared connection, so
 * it sees the caller's open transaction.
 */
export interface LinkedItems {
  /** Whether the member may open the item now: its module on, theirs to see, and still there. */
  isAvailableTo(member: Omit<ChatActor, "permission">, link: MessageLink): boolean;
}
