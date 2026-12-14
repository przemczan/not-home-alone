import { isDeleted, type Message } from "./message.ts";

/** How many characters of the message replied to a quote carries; the route tests hold it to the contracts'. */
export const REPLY_EXCERPT_MAX_LENGTH = 200;

/** The quote of the message a reply answers, as it is now. */
export interface ReplyQuote {
  readonly messageId: string;
  readonly authorId: string;
  /** The start of its text, mention tokens kept; null once it is deleted. */
  readonly text: string | null;
  readonly deleted: boolean;
}

/**
 * The quote of the message replied to: the first 200 characters of its text, counted by code
 * point so an emoji is never cut in half, or none once it is deleted.
 */
export function replyQuoteOf(
  repliedTo: Pick<Message, "id" | "authorId" | "text" | "deletedAt">,
): ReplyQuote {
  const deleted = isDeleted(repliedTo);
  return {
    messageId: repliedTo.id,
    authorId: repliedTo.authorId,
    text: deleted ? null : Array.from(repliedTo.text).slice(0, REPLY_EXCERPT_MAX_LENGTH).join(""),
    deleted,
  };
}
