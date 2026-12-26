import type { Conversation } from "../domain/conversation.ts";
import type { FileGroup } from "../domain/file-kind.ts";
import type { Message, MessageFile } from "../domain/message.ts";
import type { Poll } from "../domain/poll.ts";
import type { GivenReaction } from "../domain/reactions.ts";
import type {
  MessagePlace,
  ReadPosition,
  UnreadStart,
  UnreadSummary,
} from "../domain/read-position.ts";

/** Where a page of messages starts: the message just older than the last one shown. */
export interface MessageCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** Where a page of files starts: the file just after the last one shown. */
export interface FileCursor extends MessageCursor {
  /** The last file's place in its message, from 0. */
  readonly position: number;
}

/** Which messages a search finds: those with every word, normalised, at the start of one of theirs. */
export interface MessagesSearched {
  readonly conversationIds: readonly string[];
  /** No words find nothing. */
  readonly words: readonly string[];
  /** Only members' own posts, not those another module posted. */
  readonly ownPostsAlone?: true;
}

/** Which files of a conversation: those whose name has every word, or all when `words` is null. */
export interface FilesSearched {
  readonly conversationId: string;
  readonly words: readonly string[] | null;
  /** Both groups when null. */
  readonly group: FileGroup | null;
}

/** A file with who posted its message, and when. */
export interface PostedFile {
  readonly file: MessageFile;
  readonly authorId: string;
  readonly postedAt: Date;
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
  /** The files of the messages and of those they reply to, in each message's order. */
  readonly files: readonly MessageFile[];
  /** The messages' polls, each with its options and votes. */
  readonly polls: readonly Poll[];
}

/** A member's whole vote in a message's poll. */
export interface GivenVote {
  readonly familyId: string;
  readonly conversationId: string;
  readonly messageId: string;
  readonly memberId: string;
  /** The poll's options they choose, each once; none takes their vote back. */
  readonly optionIds: readonly string[];
  readonly at: Date;
}

/** Which messages: the messages given, a conversation's, the whole family's, or its old ones. */
export type MessagesOf =
  | { readonly messageIds: readonly string[] }
  | { readonly conversationId: string }
  | { readonly wholeFamily: true }
  | OldMessages;

/**
 * The family's messages of every conversation posted before `postedBefore` and not deleted yet, as
 * clearing chat history takes them: all of them, or with `filesAlone` only those with neither text
 * nor a link, which have files alone, as a message can't be without all three.
 */
export interface OldMessages {
  readonly postedBefore: Date;
  readonly filesAlone?: true;
}

/** A message a change took or changed, with its conversation and its place in it. */
export interface ChangedMessage extends MessagePlace {
  readonly conversationId: string;
}

/** What a delete of messages took, for whoever it tells. */
export interface DeletedMessages {
  /** The messages deleted, each once; one deleted already isn't among them. */
  readonly deleted: readonly ChangedMessage[];
  /** The ids of those of them a notification may be of: that mentioned someone, or had a closed poll. */
  readonly notifiedIds: readonly string[];
  /** The ids of those of them that were pinned. */
  readonly unpinnedIds: readonly string[];
}

/** How many chat files there are and their bytes, as {@link ChatRepository.storageUse} counts them. */
export interface FilesSize {
  /** A file's copies are no files of their own. */
  readonly fileCount: number;
  /** Copies' bytes included. */
  readonly bytes: number;
}

/** One member's files in chat, as the authors of the messages they are attached to. */
export interface AuthorStorageUse {
  readonly memberId: string;
  readonly bytes: number;
  readonly fileCount: number;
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
  /** Every conversation of the family, whoever is in it, such as for clearing chat history. */
  listAll(familyId: string): Conversation[];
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
  /** Takes the member out, with their read position in it. */
  removeMember(familyId: string, conversationId: string, memberId: string, at: Date): void;
  /**
   * Deletes the conversation for good, with its messages, memberships and read positions, and the
   * messages' mentions, reactions, pins, polls and file rows; the files themselves are the
   * caller's.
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
  /**
   * The message with those around it in its conversation, oldest first: at most `eachSide`
   * before it and as many after it, deleted ones and those another module posted left out.
   */
  listAround(message: Message, eachSide: number): Message[];
  /**
   * The messages found, newest first, deleted ones left out: at most `limit` of those older than
   * `before`, or the newest when it is null, and how many there are in all.
   */
  searchMessages(
    familyId: string,
    searched: MessagesSearched,
    before: MessageCursor | null,
    limit: number,
  ): { readonly messages: readonly Message[]; readonly total: number };
  /**
   * The conversation's files, the newest message's first and in their order in it: at most `limit`
   * of those after `after`, or the first when it is null, and how many there are in all.
   */
  listFiles(
    familyId: string,
    searched: FilesSearched,
    after: FileCursor | null,
    limit: number,
  ): { readonly files: readonly PostedFile[]; readonly total: number };
  /** Any message of the family; whether the caller sees it is its conversation's rule. */
  findMessage(familyId: string, messageId: string): Message | undefined;
  /** Adds the message, which becomes its conversation's latest. */
  addMessage(message: Message): void;
  /** Attaches the files to their message, each in its place. */
  addFiles(files: readonly MessageFile[]): void;
  /**
   * The ids of the files attached to the messages and of their copies: the one query that collects
   * a message's files, so what deletes them finds them all.
   */
  fileIdsOfMessages(familyId: string, messages: MessagesOf): string[];
  /** A file attached to a message of the family, by its original's id. */
  findFile(familyId: string, fileId: string): MessageFile | undefined;
  /** Whether the stored file is chat's: a message's original or one of its copies. */
  holdsFile(familyId: string, fileId: string): boolean;
  /**
   * The family's chat files and their bytes, copies' bytes included, by the author of their
   * message, removed members included; a file's copies are no files of their own in the count.
   */
  storageUse(familyId: string): AuthorStorageUse[];
  /** The messages' files and their bytes, counted as {@link storageUse} counts them. */
  filesSize(familyId: string, messages: MessagesOf): FilesSize;
  /** How many of the messages are not deleted yet. */
  countMessages(familyId: string, messages: MessagesOf): number;
  editMessage(familyId: string, messageId: string, text: string, at: Date): void;
  /**
   * Clears the text of each of the messages not deleted yet and marks it deleted, by whom and when;
   * its link goes, and its mentions, reactions, pin, poll and file rows with it. By set, so tens of
   * thousands of messages take a few statements.
   */
  deleteMessages(
    familyId: string,
    messages: MessagesOf,
    deletedBy: string,
    at: Date,
  ): DeletedMessages;
  /**
   * Takes the messages' file rows, the messages staying as they are; answers those that had any.
   * The files themselves are the caller's.
   */
  removeFiles(familyId: string, messages: MessagesOf): ChangedMessage[];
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
  /** Adds the poll to its message, just posted, with its options and no votes. */
  addPoll(message: Message, poll: Poll): void;
  /** The message's poll; undefined when it has none, as once it is deleted. */
  findPoll(familyId: string, messageId: string): Poll | undefined;
  /**
   * Makes the member's vote exactly the options given, one kept staying as first given; answers
   * false when it was so already.
   */
  replaceVote(vote: GivenVote): boolean;
  /** Closes the message's poll, by whom and when; answers false when it was closed already. */
  closePoll(familyId: string, messageId: string, closedBy: string, at: Date): boolean;
  /** The mentions, reactions, pins, files, polls and messages replied to of the messages given. */
  detailsOf(familyId: string, messages: readonly Message[]): MessageDetailRows;
  /**
   * The ids of the conversation's messages a notification may be of: those that mention someone, or
   * only `memberId` when given, and those whose poll is closed; only those at or before `upTo` when
   * given.
   */
  listNotifiedMessageIds(
    familyId: string,
    conversationId: string,
    filter?: { readonly memberId?: string; readonly upTo?: MessagePlace },
  ): string[];
  /**
   * The conversation as the member's family has it, for whoever names the member but not the
   * family, such as a notification's delivery.
   */
  findForMember(memberId: string, conversationId: string): Conversation | undefined;
  /** The message as the member's family has it, as `findForMember`. */
  findMessageForMember(memberId: string, messageId: string): Message | undefined;
  /** When the member was added to the private room or direct message; undefined if not in it. */
  addedAtOf(familyId: string, conversationId: string, memberId: string): Date | undefined;
  findReadPosition(
    familyId: string,
    conversationId: string,
    memberId: string,
  ): ReadPosition | undefined;
  /** The conversation's read positions, one a member who read something. */
  listReadPositions(familyId: string, conversationId: string): ReadPosition[];
  /** Adds the member's read position, or replaces theirs: whether it moves forward is the domain's. */
  saveReadPosition(position: ReadPosition): void;
  /** Deletes every read position of the member; answers the conversations they had one in. */
  deleteReadPositionsOf(familyId: string, memberId: string): string[];
  /**
   * The member's unread messages in the conversation: others', not deleted, after `start`. The
   * rule is the domain's (`unreadStartOf`); this counts by it.
   */
  unreadOf(
    familyId: string,
    conversationId: string,
    memberId: string,
    start: UnreadStart,
  ): UnreadSummary;
}
