import { isDeleted, type Message, type MessageFile, type MessageLink } from "./message.ts";

/** How many characters of the message replied to a quote carries; the route tests hold it to the contracts'. */
export const REPLY_EXCERPT_MAX_LENGTH = 200;

/** The quote of the message a reply answers, as it is now. */
export interface ReplyQuote {
  readonly messageId: string;
  readonly authorId: string;
  /** The start of its text, mention tokens kept; null once it is deleted. */
  readonly text: string | null;
  /** How many files it carries, so a quote of files alone shows them; 0 once it is deleted. */
  readonly fileCount: number;
  /** Its first file's name; null when it has none. */
  readonly firstFileName: string | null;
  /** Its link, resolved for each reader as the quote is answered; null once it is deleted. */
  readonly link: MessageLink | null;
  readonly deleted: boolean;
}

/**
 * The quote of the message replied to: the first 200 characters of its text, counted by code
 * point so an emoji is never cut in half, its files, in order, and its link; none of them once it
 * is deleted.
 */
export function replyQuoteOf(
  repliedTo: Pick<Message, "id" | "authorId" | "text" | "deletedAt" | "link">,
  files: readonly Pick<MessageFile, "name">[],
): ReplyQuote {
  const deleted = isDeleted(repliedTo);
  const quotedFiles = deleted ? [] : files;
  return {
    messageId: repliedTo.id,
    authorId: repliedTo.authorId,
    text: deleted ? null : Array.from(repliedTo.text).slice(0, REPLY_EXCERPT_MAX_LENGTH).join(""),
    fileCount: quotedFiles.length,
    firstFileName: quotedFiles[0]?.name ?? null,
    link: deleted ? null : repliedTo.link,
    deleted,
  };
}
