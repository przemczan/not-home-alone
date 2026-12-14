import { typingEvent, type ChatMessage, type LiveEvent } from "@nothomealone/contracts";
import { useEffect, useRef, useSyncExternalStore } from "react";

/** How long a member shows as typing after their last typing event. */
export const TYPING_SHOWN_MS = 5000;

const NOBODY: readonly string[] = Object.freeze([]);

/**
 * Who is typing in each conversation, in the order they started, as the live typing events tell
 * it. It lives outside React, as the events arrive whichever screen is open, and holds only what
 * the next few seconds show: nothing the server keeps.
 */
const typing = new Map<string, readonly string[]>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();

const timerKey = (conversationId: string, memberId: string) => `${conversationId} ${memberId}`;

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The member typing in the conversation, shown for 5 seconds from now. */
export function noteTyping(conversationId: string, memberId: string): void {
  const key = timerKey(conversationId, memberId);
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      stopTyping(conversationId, memberId);
    }, TYPING_SHOWN_MS),
  );
  const shown = typing.get(conversationId) ?? NOBODY;
  if (shown.includes(memberId)) return;
  typing.set(conversationId, [...shown, memberId]);
  notify();
}

/** The member no longer shows as typing in the conversation, as once their message arrived. */
export function stopTyping(conversationId: string, memberId: string): void {
  const key = timerKey(conversationId, memberId);
  clearTimeout(timers.get(key));
  timers.delete(key);
  const shown = typing.get(conversationId) ?? NOBODY;
  if (!shown.includes(memberId)) return;
  const rest = shown.filter((shownId) => shownId !== memberId);
  if (rest.length === 0) typing.delete(conversationId);
  else typing.set(conversationId, rest);
  notify();
}

/** Forgets everyone typing everywhere, as once the member signs out. */
export function clearTyping(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  if (typing.size === 0) return;
  typing.clear();
  notify();
}

/** The live handler of `chat.typing`; an event it can't read shows nobody. */
export function handleTypingEvent(event: LiveEvent): void {
  const parsed = typingEvent.schema.safeParse(event);
  if (parsed.success) noteTyping(parsed.data.conversationId, parsed.data.memberId);
}

/**
 * The members typing in the conversation, in the order they started, never the viewer: the
 * server sends the event to the whole audience, and another tab of theirs may be typing.
 */
export function useTypingMembers(
  conversationId: string,
  viewerId: string | undefined,
): readonly string[] {
  const shown = useSyncExternalStore(subscribe, () => typing.get(conversationId) ?? NOBODY);
  return shown.filter((memberId) => memberId !== viewerId);
}

/**
 * Takes a member off the typing line once their message arrives. The posted event names the
 * message, not its author, so this watches the conversation's messages instead: each newer than
 * the newest seen before, once the refetch the event caused brings it, stops its author typing.
 * Older pages loading change nothing, and the first load stops no one; a conversation loaded with
 * no messages yet counts as seen, so its first message stops its author too.
 *
 * @param messages The conversation's messages, oldest first; undefined while not loaded yet.
 */
export function useStopTypingOnPost(
  conversationId: string,
  messages: readonly ChatMessage[] | undefined,
) {
  // The newest message seen in the conversation, null when it had none; nothing before it loads.
  const newestSeen = useRef<{ conversationId: string; messageId: string | null } | undefined>(
    undefined,
  );
  const newestId = messages === undefined ? undefined : (messages.at(-1)?.id ?? null);
  useEffect(() => {
    if (messages === undefined || newestId === undefined) return;
    const previous =
      newestSeen.current?.conversationId === conversationId ? newestSeen.current : undefined;
    if (previous?.messageId === newestId) return;
    newestSeen.current = { conversationId, messageId: newestId };
    if (previous === undefined) return;
    const index =
      previous.messageId === null
        ? -1
        : messages.findIndex((message) => message.id === previous.messageId);
    if (previous.messageId !== null && index < 0) return;
    for (const message of messages.slice(index + 1)) stopTyping(conversationId, message.authorId);
  }, [conversationId, messages, newestId]);
}
