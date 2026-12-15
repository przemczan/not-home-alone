import type { MentionValue } from "@nothomealone/design-system";

/**
 * What the member has typed and not sent, by conversation, for this tab: switching to another
 * conversation and back finds it where it was. Sending clears it; signing out forgets them all.
 */
const drafts = new Map<string, MentionValue>();

/** The conversation's draft, if the member left one. */
export function draftOf(conversationId: string): MentionValue | undefined {
  return drafts.get(conversationId);
}

/** Keeps the conversation's draft; a blank one is forgotten. */
export function keepDraft(conversationId: string, value: MentionValue): void {
  if (value.text.trim() === "") drafts.delete(conversationId);
  else drafts.set(conversationId, value);
}

/** Forgets the conversation's draft, as when it is sent. */
export function clearDraft(conversationId: string): void {
  drafts.delete(conversationId);
}

/** Forgets every draft, as the member signs out. */
export function clearDrafts(): void {
  drafts.clear();
}
