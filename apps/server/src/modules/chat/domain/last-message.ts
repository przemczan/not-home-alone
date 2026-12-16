import type { Message, MessageLink } from "./message.ts";

/** How many characters of its first line a last message carries; the route tests hold it to the contracts'. */
export const LAST_MESSAGE_TEXT_MAX_LENGTH = 140;

/** A conversation's newest message that isn't deleted, as its list shows it. */
export interface LastMessage {
  readonly id: string;
  readonly authorId: string;
  /** Its first line, cut to 140 characters with a mention kept whole; empty with files or a link alone. */
  readonly text: string;
  readonly fileCount: number;
  /** Its link, resolved for each reader as the list is answered. */
  readonly link: MessageLink | null;
  readonly createdAt: Date;
}

/** A mention token as the contracts' parser reads it: `<@memberId>`, the id a uuid. */
const MENTION_TOKEN =
  /<@[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}>/g;

/**
 * The last message the conversation's list shows of the message, how many files it carries and its
 * link.
 */
export function lastMessageOf(
  message: Pick<Message, "id" | "authorId" | "text" | "createdAt" | "link">,
  fileCount: number,
): LastMessage {
  return {
    id: message.id,
    authorId: message.authorId,
    text: lastMessageTextOf(message.text),
    fileCount,
    link: message.link,
    createdAt: message.createdAt,
  };
}

/**
 * The text's first line, cut to 140 characters, counted by code point so an emoji is never cut in
 * half. A mention token the cut falls in is kept whole, running past 140 characters, since a half
 * token would show as raw text and the token shows as the member's shorter name.
 */
export function lastMessageTextOf(text: string): string {
  const firstLine = text.split("\n", 1)[0]!.replace(/\r$/, "");
  const characters = Array.from(firstLine);
  if (characters.length <= LAST_MESSAGE_TEXT_MAX_LENGTH) return firstLine;
  let cut = LAST_MESSAGE_TEXT_MAX_LENGTH;
  for (const match of firstLine.matchAll(MENTION_TOKEN)) {
    const start = Array.from(firstLine.slice(0, match.index)).length;
    if (start >= LAST_MESSAGE_TEXT_MAX_LENGTH) break;
    // A token is ASCII, so its code points are its UTF-16 units.
    const end = start + match[0].length;
    if (end > LAST_MESSAGE_TEXT_MAX_LENGTH) cut = end;
  }
  return characters.slice(0, cut).join("");
}
