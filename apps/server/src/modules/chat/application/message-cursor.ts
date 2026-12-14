import { InvalidChatInput } from "../domain/errors.ts";
import type { Message } from "../domain/message.ts";
import type { MessageCursor } from "../ports/chat-repository.ts";

/**
 * The opaque `nextCursor` of a page: the last message's time and id, so the next page starts just
 * older than it, whatever was posted meanwhile.
 */
export function cursorOf(message: Pick<Message, "createdAt" | "id">): string {
  return Buffer.from(`${String(message.createdAt.getTime())}.${message.id}`).toString("base64url");
}

/** The cursor a page gave. Throws `InvalidChatInput` for anything else. */
export function parseCursor(cursor: string): MessageCursor {
  const [time, id, ...rest] = Buffer.from(cursor, "base64url").toString("utf8").split(".");
  const ms = Number(time);
  if (id === undefined || id === "" || rest.length > 0 || !Number.isSafeInteger(ms) || ms < 0) {
    throw new InvalidChatInput("The cursor isn't one a page of messages gave.");
  }
  return { createdAt: new Date(ms), id };
}
