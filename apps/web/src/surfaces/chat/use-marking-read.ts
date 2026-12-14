import type { ChatConversation, ChatMessage } from "@nothomealone/contracts";
import { useEffect, useRef } from "react";
import { messagesOf, useMarkRead, useMessages } from "../../api/chat.ts";
import { usePageVisible } from "../../shell/use-page-visible.ts";

/**
 * Whether the newest message loaded is after the member's read position: it isn't the position
 * itself, nor before it. A position among no loaded message is older than all of them, as the
 * newest page is always loaded.
 */
export function readsFurther(
  messages: readonly ChatMessage[],
  lastReadMessageId: string | null,
): boolean {
  const newest = messages.length - 1;
  if (newest < 0) return false;
  if (lastReadMessageId === null) return true;
  const position = messages.findIndex((message) => message.id === lastReadMessageId);
  return position === -1 || position < newest;
}

/**
 * Moves the member's read position to the newest message loaded while the conversation is open and
 * the page shows: when it opens, as each message arrives, and when the page shows again. `ready`
 * holds it back until the conversation was read since the page opened, so its position isn't a
 * cached one. A message is sent once, whatever the answer.
 */
export function useMarkingRead(conversation: ChatConversation, ready: boolean): void {
  const messages = useMessages(conversation.id);
  const markRead = useMarkRead(conversation.id);
  const visible = usePageVisible();
  const sent = useRef<string | undefined>(undefined);
  const { mutate } = markRead;
  const shown = messagesOf(messages.data);
  const newest = shown.at(-1)?.id;
  const further =
    ready && messages.isFetchedAfterMount && readsFurther(shown, conversation.lastReadMessageId);

  useEffect(() => {
    if (!further || !visible || newest === undefined || newest === sent.current) return;
    sent.current = newest;
    mutate(newest);
  }, [further, visible, newest, mutate]);
}
