/** A message of a conversation; a deleted one keeps no text, no files and no link. */
export interface Message {
  readonly id: string;
  readonly familyId: string;
  readonly conversationId: string;
  readonly authorId: string;
  /** Empty once deleted, and may be empty on a message with files or a link. */
  readonly text: string;
  readonly createdAt: Date;
  readonly editedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly deletedBy: string | null;
  /** The message it replies to, in the same conversation; set when posted, never changed. */
  readonly replyToId: string | null;
  /**
   * Its link to another module's item (docs/chat/spec.md#links), resolved for each reader; set when
   * posted, never changed, and null once deleted.
   */
  readonly link: MessageLink | null;
  /**
   * The key of the module that posted it as its author, such as Location's check-in; null for a
   * member's own post. Set when posted, never changed. Members' assistants never see such a message
   * (docs/integrations/assistants.md#actions).
   */
  readonly postedByModule: string | null;
}

/** A link to another module's item, as a message stores it: never its title or address. */
export interface MessageLink {
  /** The key of the module the item is in. */
  readonly module: string;
  /** The item's id, in its own module. */
  readonly itemId: string;
}

export function isDeleted(message: Pick<Message, "deletedAt">): boolean {
  return message.deletedAt !== null;
}

/**
 * The WebP copies the server made of an image, or of a video's poster frame
 * (docs/chat/decisions/0004-image-copies-without-metadata.md, 0008), each a stored file of its own.
 */
export interface FileCopies {
  readonly thumbnailId: string;
  readonly displayId: string;
  /** The upright original's size, or the poster frame's for a video, in pixels. */
  readonly width: number;
  readonly height: number;
}

/** Which of a file's copies: the thumbnail shown in the message, or the display copy opened. */
export type FileCopy = "thumbnail" | "display";

/**
 * A file attached to a message, in its place among the message's files. Its name, type and size
 * are the stored original's, copied when attached, and never change, as a stored file never does:
 * the server's prepared original in place of the upload when it made one.
 */
export interface MessageFile {
  /** The stored original's id, which the storage port keeps it under. */
  readonly id: string;
  readonly familyId: string;
  readonly messageId: string;
  /** Where it shows in the message, from 0. */
  readonly position: number;
  readonly name: string;
  readonly mediaType: string;
  /** Bytes. */
  readonly size: number;
  /** The copies the server made; null for a file kept as sent, or a video with no poster. */
  readonly copies: FileCopies | null;
  readonly createdAt: Date;
}

/** The stored id of the file's copy; undefined when the server made none. */
export function copyIdOf(file: Pick<MessageFile, "copies">, copy: FileCopy): string | undefined {
  if (file.copies === null) return undefined;
  return copy === "thumbnail" ? file.copies.thumbnailId : file.copies.displayId;
}
