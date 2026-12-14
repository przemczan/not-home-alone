import { CHAT_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The conversations screen. */
export const chatPath: string = `/${CHAT_MODULE_KEY}`;

/** One conversation's screen. */
export function conversationPath(conversationId: string): string {
  return `${chatPath}/${encodeURIComponent(conversationId)}`;
}
