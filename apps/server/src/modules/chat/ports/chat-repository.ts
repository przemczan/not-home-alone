import type { Conversation } from "../domain/conversation.ts";
import type { Message } from "../domain/message.ts";

/** Where a page of messages starts: the message just older than the last one shown. */
export interface MessageCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/**
 * The family's conversations, their members and their messages; every call names the family it
 * reads or changes, and an id of another family is never found.
 */
export interface ChatRepository {
  /**
   * The family's General, made with this id and time when it has none yet. Made on first use rather
   * than with the family; two requests making it at once still leave one.
   */
  ensureGeneral(familyId: string, id: string, at: Date): Conversation;
  /** General, every family room, and the private rooms and direct messages the member is in. */
  listSeenBy(familyId: string, memberId: string): Conversation[];
  /** Any conversation of the family; whether the caller sees it is the domain's rule. */
  find(familyId: string, conversationId: string): Conversation | undefined;
  /** The private rooms and direct messages the member is in, such as for their removal. */
  listMembershipsOf(familyId: string, memberId: string): Conversation[];
  /** Adds a family or private room, with its members added by its maker when it was made. */
  addRoom(room: Conversation): void;
  /**
   * The pair's one direct message: the one there is, whichever member started it, or `direct`,
   * made now. `made` says which.
   */
  openDirect(direct: Conversation): { readonly conversation: Conversation; readonly made: boolean };
  rename(familyId: string, conversationId: string, name: string, at: Date): void;
  /** Adds the members, by whom and when; one already in stays as they were. */
  addMembers(
    familyId: string,
    conversationId: string,
    memberIds: readonly string[],
    addedBy: string,
    at: Date,
  ): void;
  removeMember(familyId: string, conversationId: string, memberId: string, at: Date): void;
  /** Deletes the conversation for good, with its messages and memberships. */
  deleteConversation(familyId: string, conversationId: string): void;
  /**
   * A page of the conversation's messages, newest first: at most `limit` of those older than
   * `before`, or the newest when it is null. Deleted ones are included.
   */
  listMessages(
    familyId: string,
    conversationId: string,
    before: MessageCursor | null,
    limit: number,
  ): Message[];
  /** Any message of the family; whether the caller sees it is its conversation's rule. */
  findMessage(familyId: string, messageId: string): Message | undefined;
  /** Adds the message, which becomes its conversation's latest. */
  addMessage(message: Message): void;
  editMessage(familyId: string, messageId: string, text: string, at: Date): void;
  /** Clears the message's text and marks it deleted, by whom and when. */
  deleteMessage(familyId: string, messageId: string, deletedBy: string, at: Date): void;
}
