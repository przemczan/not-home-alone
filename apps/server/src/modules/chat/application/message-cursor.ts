import { InvalidChatInput } from "../domain/errors.ts";
import type { Message } from "../domain/message.ts";
import type { FileCursor, MessageCursor, PostedFile } from "../ports/chat-repository.ts";

/**
 * The opaque `nextCursor` of a page: the last message's time and id, so the next page starts just
 * older than it, whatever was posted meanwhile.
 */
export function cursorOf(message: Pick<Message, "createdAt" | "id">): string {
  return encoded([message.createdAt.getTime(), message.id]);
}

/** The cursor a page gave. Throws `InvalidChatInput` for anything else. */
export function parseCursor(cursor: string): MessageCursor {
  const [time, id, ...rest] = decoded(cursor);
  if (rest.length > 0) throw notACursor();
  return messageCursor(time, id);
}

/** The `nextCursor` of a page of files: the last one's message and its place in it. */
export function fileCursorOf({ file, postedAt }: PostedFile): string {
  return encoded([postedAt.getTime(), file.messageId, file.position]);
}

/** The cursor a page of files gave. Throws `InvalidChatInput` for anything else. */
export function parseFileCursor(cursor: string): FileCursor {
  const [time, id, place, ...rest] = decoded(cursor);
  const position = Number(place);
  if (rest.length > 0 || !isCount(position)) throw notACursor();
  return { ...messageCursor(time, id), position };
}

function encoded(parts: readonly (string | number)[]): string {
  return Buffer.from(parts.join(".")).toString("base64url");
}

function decoded(cursor: string): string[] {
  return Buffer.from(cursor, "base64url").toString("utf8").split(".");
}

function messageCursor(time: string | undefined, id: string | undefined): MessageCursor {
  const ms = Number(time);
  if (id === undefined || id === "" || !isCount(ms)) throw notACursor();
  return { createdAt: new Date(ms), id };
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function notACursor(): InvalidChatInput {
  return new InvalidChatInput("The cursor isn't one a page gave.");
}
