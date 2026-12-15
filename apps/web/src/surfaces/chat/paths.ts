import { CHAT_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The conversations screen. */
export const chatPath: string = `/${CHAT_MODULE_KEY}`;

/** One conversation's screen. */
export function conversationPath(conversationId: string): string {
  return `${chatPath}/${encodeURIComponent(conversationId)}`;
}

/** The conversation a path of Chat opens, if any. */
export function conversationIdOf(pathname: string): string | undefined {
  const prefix = `${chatPath}/`;
  if (!pathname.startsWith(prefix)) return undefined;
  const rest = pathname.slice(prefix.length);
  return rest === "" || rest.includes("/") ? undefined : decodeURIComponent(rest);
}
