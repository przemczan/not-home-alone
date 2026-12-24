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
 * cached one. A message is sent once, whatever the answer, and again when a poll shown is closed: a
 * poll may close long after its message was read, and reading marks its notification read.
 */
export function useMarkingRead(conversation: ChatConversation, ready: boolean): void {
  const messages = useMessages(conversation.id);
  const markRead = useMarkRead(conversation.id);
  const visible = usePageVisible();
  const sent = useRef<string | undefined>(undefined);
  const { mutate } = markRead;
  const shown = messagesOf(messages.data);
  const newest = shown.at(-1)?.id;
  const closedPolls = shown.filter((message) => (message.poll?.closed ?? null) !== null);
  const unsent =
    ready &&
    messages.isFetchedAfterMount &&
    (closedPolls.length > 0 || readsFurther(shown, conversation.lastReadMessageId));
  const reading = [newest, ...closedPolls.map((message) => message.id)].join(" ");

  useEffect(() => {
    if (!unsent || !visible || newest === undefined || reading === sent.current) return;
    sent.current = reading;
    mutate(newest);
  }, [unsent, visible, newest, reading, mutate]);
}
