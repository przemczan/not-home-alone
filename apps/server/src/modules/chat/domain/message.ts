/** A message of a conversation; a deleted one keeps no text and no files. */
export interface Message {
  readonly id: string;
  readonly familyId: string;
  readonly conversationId: string;
  readonly authorId: string;
  /** Empty once deleted, and may be empty on a message with files. */
  readonly text: string;
  readonly createdAt: Date;
  readonly editedAt: Date | null;
  readonly deletedAt: Date | null;
  readonly deletedBy: string | null;
  /** The message it replies to, in the same conversation; set when posted, never changed. */
  readonly replyToId: string | null;
}

export function isDeleted(message: Pick<Message, "deletedAt">): boolean {
  return message.deletedAt !== null;
}

/**
 * A file attached to a message, in its place among the message's files. Its name, type and size
 * are copied from the stored file when attached, and never change, as a stored file never does.
 */
export interface MessageFile {
  /** The stored file's id, which the storage port keeps it under. */
  readonly id: string;
  readonly familyId: string;
  readonly messageId: string;
  /** Where it shows in the message, from 0. */
  readonly position: number;
  readonly name: string;
  readonly mediaType: string;
  /** Bytes. */
  readonly size: number;
  readonly createdAt: Date;
}
