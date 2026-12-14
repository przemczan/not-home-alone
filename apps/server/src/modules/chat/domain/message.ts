/** A message of a conversation; a deleted one keeps no text. */
export interface Message {
  readonly id: string;
  readonly familyId: string;
  readonly conversationId: string;
  readonly authorId: string;
  /** Empty once deleted. */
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
