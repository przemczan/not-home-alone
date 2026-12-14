import type { Conversation } from "../domain/conversation.ts";
import type { Message } from "../domain/message.ts";
import type { GivenReaction } from "../domain/reactions.ts";

/** Where a page of messages starts: the message just older than the last one shown. */
export interface MessageCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** Who pinned a message, and when. */
export interface PinRow {
  readonly messageId: string;
  readonly pinnedBy: string;
  readonly pinnedAt: Date;
}

/** What messages show besides their own fields, as stored. */
export interface MessageDetailRows {
  /** Each message's mentions, in the order first mentioned in its text. */
  readonly mentions: readonly { readonly messageId: string; readonly memberId: string }[];
  /** Their reactions, in the order they were given. */
  readonly reactions: readonly GivenReaction[];
  readonly pins: readonly PinRow[];
  /** The messages they reply to, deleted ones included. */
  readonly repliedTo: readonly Message[];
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
  /**
   * Deletes the conversation for good, with its messages and memberships, and their mentions,
   * reactions and pins.
   */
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
  /**
   * Clears the message's text and marks it deleted, by whom and when; its mentions, reactions and
   * pin go with it. Answers whether it was pinned.
   */
  deleteMessage(
    familyId: string,
    messageId: string,
    deletedBy: string,
    at: Date,
  ): { readonly unpinned: boolean };
  /** The message's mentions become exactly the members given, as its text was posted or edited. */
  replaceMentions(
    familyId: string,
    conversationId: string,
    messageId: string,
    memberIds: readonly string[],
  ): void;
  /** Gives the reaction; answers false when the member had given that emoji already. */
  addReaction(reaction: GivenReaction): boolean;
  /** Takes the member's reaction with the emoji off; answers false when there was none. */
  removeReaction(familyId: string, messageId: string, memberId: string, emoji: string): boolean;
  /** Pins the message, by whom and when; answers false when it was pinned already. */
  pin(
    familyId: string,
    conversationId: string,
    messageId: string,
    pinnedBy: string,
    at: Date,
  ): boolean;
  /** Unpins the message; answers false when it wasn't pinned. */
  unpin(familyId: string, messageId: string): boolean;
  /** The conversation's pinned messages, the latest pinned first. */
  listPinned(familyId: string, conversationId: string): Message[];
  /** The mentions, reactions, pins and messages replied to of the messages given. */
  detailsOf(familyId: string, messages: readonly Message[]): MessageDetailRows;
}
