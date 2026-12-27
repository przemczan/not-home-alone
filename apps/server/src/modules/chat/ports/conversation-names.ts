/** What a conversation without a name of its own is called. */
export interface ConversationNames {
  /** General's name in the member's language, as the apps show it. */
  general(memberId: string): string;
}
