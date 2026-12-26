/** The app's path of a conversation; a single message has none of its own. */
export function conversationPath(conversationId: string): string {
  return `/chat/${conversationId}`;
}
