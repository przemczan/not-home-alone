import type { Conversation } from "../domain/conversation.ts";

/**
 * Tells open screens what changed in chat, by ids only, so they fetch what they show again. Called
 * after the change has committed, never for a change that didn't happen. Each takes the
 * conversation whose audience hears it: as it is now, or as it was before it was deleted.
 */
export interface ChatChanges {
  /** The conversation now shows for the members given, or for its whole audience when left out. */
  conversationShown(conversation: Conversation, toMemberIds?: readonly string[]): void;
  /** Its name or members changed: its audience hears it, but for the members left out. */
  conversationChanged(conversation: Conversation, exceptMemberIds?: readonly string[]): void;
  /** The conversation no longer shows for the members given, or for its whole audience when left out. */
  conversationHidden(conversation: Conversation, toMemberIds?: readonly string[]): void;
  messagePosted(conversation: Conversation, messageId: string): void;
  messageEdited(conversation: Conversation, messageId: string): void;
  messageDeleted(conversation: Conversation, messageId: string): void;
  /** A reaction was given to the message or taken off it. */
  reactionsChanged(conversation: Conversation, messageId: string): void;
  /** The message was pinned or unpinned, or deleted while pinned. */
  pinsChanged(conversation: Conversation, messageId: string): void;
  /** The message's poll changed: a vote was given, changed or taken back, or it was closed. */
  pollChanged(conversation: Conversation, messageId: string): void;
  /**
   * The member's read position moved, or went with their removal. Never for a post moving its
   * author's own, as screens read the positions again on the message posted.
   */
  readPositionChanged(conversation: Conversation, memberId: string): void;
  /**
   * The member is typing: sent at once, as it changes nothing, and never kept for replay, so a
   * screen that missed it never hears of it.
   */
  typing(conversation: Conversation, memberId: string): void;
}
