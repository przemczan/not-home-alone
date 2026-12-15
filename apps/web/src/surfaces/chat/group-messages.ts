import type { ChatMessage } from "@nothomealone/contracts";
import type { MessageBubbleGrouped } from "@nothomealone/design-system";

/** How far apart one member's messages may be and still share a group. */
export const GROUP_GAP_MS = 5 * 60 * 1000;

/** One member's messages in a row, each within 5 minutes of the one before, shown under one name. */
export interface MessageGroup {
  readonly kind: "group";
  /** Its first message's id. */
  readonly key: string;
  readonly authorId: string;
  readonly messages: readonly ChatMessage[];
}

/** "New messages", above the first message the member hadn't read as the conversation opened. */
export interface NewMessagesRule {
  readonly kind: "new-messages";
}

/** The messages of one local day, under its label. */
export interface MessageDay {
  /** The day, as `Date.toDateString` gives it. */
  readonly key: string;
  /** When its first message was posted, which names the day. */
  readonly at: Date;
  readonly blocks: readonly (MessageGroup | NewMessagesRule)[];
}

/** Where the group's `index`th message of `length` sits, which joins the corners between bubbles. */
export function positionIn(index: number, length: number): MessageBubbleGrouped {
  if (length === 1) return "single";
  if (index === 0) return "first";
  return index === length - 1 ? "last" : "middle";
}

/**
 * The messages, oldest first, by local day, then grouped: a group ends at another author, more
 * than 5 minutes after the previous message, a new day, or the "New messages" rule, which goes
 * above `newMessagesFrom`.
 */
export function groupOf(
  messages: readonly ChatMessage[],
  newMessagesFrom: string | null | undefined,
): MessageDay[] {
  const days: { key: string; at: Date; blocks: (MessageGroup | NewMessagesRule)[] }[] = [];
  let previous: ChatMessage | undefined;
  for (const message of messages) {
    const at = new Date(message.createdAt);
    const dayKey = at.toDateString();
    let day = days.at(-1);
    if (day?.key !== dayKey) {
      day = { key: dayKey, at, blocks: [] };
      days.push(day);
    }
    const ruled = message.id === newMessagesFrom;
    if (ruled) day.blocks.push({ kind: "new-messages" });
    const last = day.blocks.at(-1);
    if (
      !ruled &&
      last?.kind === "group" &&
      previous !== undefined &&
      previous.authorId === message.authorId &&
      at.getTime() - new Date(previous.createdAt).getTime() <= GROUP_GAP_MS
    ) {
      day.blocks[day.blocks.length - 1] = { ...last, messages: [...last.messages, message] };
    } else {
      day.blocks.push({
        kind: "group",
        key: message.id,
        authorId: message.authorId,
        messages: [message],
      });
    }
    previous = message;
  }
  return days;
}
