import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  sum,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "../../../../platform/database/open.ts";
import { files as storedFiles } from "../../../../platform/database/schema.ts";
import { directKeyOf, type Conversation } from "../../domain/conversation.ts";
import { lastMessageOf, type LastMessage } from "../../domain/last-message.ts";
import type { Message, MessageFile, MessageLink } from "../../domain/message.ts";
import type { FileGroup } from "../../domain/file-kind.ts";
import type { Poll } from "../../domain/poll.ts";
import type { GivenReaction } from "../../domain/reactions.ts";
import type {
  MessagePlace,
  ReadPosition,
  UnreadStart,
  UnreadSummary,
} from "../../domain/read-position.ts";
import type {
  AuthorStorageUse,
  ChangedMessage,
  ChatRepository,
  DeletedMessages,
  FileCursor,
  FilesSearched,
  FilesSize,
  GivenVote,
  MessageCursor,
  MessageDetailRows,
  MessagesOf,
  MessagesSearched,
  PostedFile,
} from "../../ports/chat-repository.ts";
import {
  chatConversationMembers,
  chatConversations,
  chatMessageFiles,
  chatMessageMentions,
  chatMessagePins,
  chatMessageReactions,
  chatMessages,
  chatPollOptions,
  chatPolls,
  chatPollVotes,
  chatReadPositions,
} from "./schema.ts";

type ConversationRow = typeof chatConversations.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteChatRepository implements ChatRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  ensureGeneral(familyId: string, id: string, at: Date): Conversation {
    // The unique index on the family's General makes a second insert do nothing, so two requests
    // making it at once leave one, and both read it back.
    this.#db
      .insert(chatConversations)
      .values({
        id,
        familyId,
        kind: "general",
        name: null,
        createdBy: null,
        directKey: null,
        createdAt: at,
        updatedAt: at,
        lastMessageAt: null,
      })
      .onConflictDoNothing()
      .run();
    const general = this.#conversations(familyId, eq(chatConversations.kind, "general"))[0];
    if (general === undefined) throw new Error("The family's General was neither found nor made");
    return general;
  }

  listSeenBy(familyId: string, memberId: string): Conversation[] {
    return this.#conversations(
      familyId,
      or(
        inArray(chatConversations.kind, ["general", "family-room"]),
        inArray(chatConversations.id, this.#membershipsOf(familyId, memberId)),
      ),
    );
  }

  find(familyId: string, conversationId: string): Conversation | undefined {
    return this.#conversations(familyId, eq(chatConversations.id, conversationId))[0];
  }

  listAll(familyId: string): Conversation[] {
    return this.#conversations(familyId, undefined);
  }

  listMembershipsOf(familyId: string, memberId: string): Conversation[] {
    return this.#conversations(
      familyId,
      inArray(chatConversations.id, this.#membershipsOf(familyId, memberId)),
    );
  }

  addRoom(room: Conversation): void {
    this.#db.insert(chatConversations).values(rowOf(room, null)).run();
    this.#insertMembers(room, room.memberIds);
  }

  openDirect(direct: Conversation): {
    readonly conversation: Conversation;
    readonly made: boolean;
  } {
    const [memberId, otherMemberId] = direct.memberIds;
    if (memberId === undefined || otherMemberId === undefined) {
      throw new Error("A direct message is between two members");
    }
    const directKey = directKeyOf(memberId, otherMemberId);
    // The unique index on the pair's key makes the insert do nothing when either member started one.
    const { changes } = this.#db
      .insert(chatConversations)
      .values(rowOf(direct, directKey))
      .onConflictDoNothing()
      .run();
    if (changes > 0) this.#insertMembers(direct, direct.memberIds);
    const conversation = this.#conversations(
      direct.familyId,
      eq(chatConversations.directKey, directKey),
    )[0];
    if (conversation === undefined) throw new Error("The pair's direct message wasn't made");
    return { conversation, made: changes > 0 };
  }

  rename(familyId: string, conversationId: string, name: string, at: Date): void {
    this.#db
      .update(chatConversations)
      .set({ name, updatedAt: at })
      .where(
        and(eq(chatConversations.familyId, familyId), eq(chatConversations.id, conversationId)),
      )
      .run();
  }

  addMembers(
    familyId: string,
    conversationId: string,
    memberIds: readonly string[],
    addedBy: string,
    at: Date,
  ): void {
    if (memberIds.length === 0) return;
    this.#db
      .insert(chatConversationMembers)
      .values(
        memberIds.map((memberId) => ({ familyId, conversationId, memberId, addedBy, addedAt: at })),
      )
      .onConflictDoNothing()
      .run();
    this.#touch(familyId, conversationId, at);
  }

  removeMember(familyId: string, conversationId: string, memberId: string, at: Date): void {
    this.#db
      .delete(chatConversationMembers)
      .where(
        and(
          eq(chatConversationMembers.familyId, familyId),
          eq(chatConversationMembers.conversationId, conversationId),
          eq(chatConversationMembers.memberId, memberId),
        ),
      )
      .run();
    this.#db
      .delete(chatReadPositions)
      .where(
        and(
          eq(chatReadPositions.familyId, familyId),
          eq(chatReadPositions.conversationId, conversationId),
          eq(chatReadPositions.memberId, memberId),
        ),
      )
      .run();
    this.#touch(familyId, conversationId, at);
  }

  deleteConversation(familyId: string, conversationId: string): void {
    // A message's files, mentions, reactions, pin, poll and read positions first, for their foreign
    // keys.
    this.#db
      .delete(chatMessageFiles)
      .where(
        and(
          eq(chatMessageFiles.familyId, familyId),
          inArray(chatMessageFiles.messageId, this.#messageIdsWhere(familyId, { conversationId })),
        ),
      )
      .run();
    for (const table of [
      chatMessageMentions,
      chatMessageReactions,
      chatMessagePins,
      chatPollVotes,
      chatPollOptions,
      chatPolls,
      chatReadPositions,
    ]) {
      this.#db
        .delete(table)
        .where(and(eq(table.familyId, familyId), eq(table.conversationId, conversationId)))
        .run();
    }
    this.#db
      .delete(chatMessages)
      .where(
        and(eq(chatMessages.familyId, familyId), eq(chatMessages.conversationId, conversationId)),
      )
      .run();
    this.#db
      .delete(chatConversationMembers)
      .where(
        and(
          eq(chatConversationMembers.familyId, familyId),
          eq(chatConversationMembers.conversationId, conversationId),
        ),
      )
      .run();
    this.#db
      .delete(chatConversations)
      .where(
        and(eq(chatConversations.familyId, familyId), eq(chatConversations.id, conversationId)),
      )
      .run();
  }

  listMessages(
    familyId: string,
    conversationId: string,
    before: MessageCursor | null,
    limit: number,
  ): Message[] {
    return this.#db
      .select()
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.familyId, familyId),
          eq(chatMessages.conversationId, conversationId),
          before === null ? undefined : olderThan(before),
        ),
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(limit)
      .all()
      .map(messageOf);
  }

  listAround(message: Message, eachSide: number): Message[] {
    const shown = and(
      eq(chatMessages.familyId, message.familyId),
      eq(chatMessages.conversationId, message.conversationId),
      isNull(chatMessages.deletedAt),
      isNull(chatMessages.postedByModule),
    );
    const older = this.#db
      .select()
      .from(chatMessages)
      .where(and(shown, olderThan(message)))
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(eachSide)
      .all();
    const newer = this.#db
      .select()
      .from(chatMessages)
      .where(and(shown, newerThan(message)))
      .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
      .limit(eachSide)
      .all();
    return [...older.toReversed().map(messageOf), message, ...newer.map(messageOf)];
  }

  searchMessages(
    familyId: string,
    searched: MessagesSearched,
    before: MessageCursor | null,
    limit: number,
  ): { readonly messages: readonly Message[]; readonly total: number } {
    if (searched.words.length === 0) return { messages: [], total: 0 };
    const found = and(
      eq(chatMessages.familyId, familyId),
      inArray(chatMessages.conversationId, [...searched.conversationIds]),
      isNull(chatMessages.deletedAt),
      textMatches(chatMessages.text, searched.words),
      searched.ownPostsAlone === true ? isNull(chatMessages.postedByModule) : undefined,
    );
    const total = this.#db.select({ total: count() }).from(chatMessages).where(found).get();
    const rows = this.#db
      .select()
      .from(chatMessages)
      .where(and(before === null ? undefined : olderThan(before), found))
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(limit)
      .all();
    return { messages: rows.map(messageOf), total: total?.total ?? 0 };
  }

  listFiles(
    familyId: string,
    searched: FilesSearched,
    after: FileCursor | null,
    limit: number,
  ): { readonly files: readonly PostedFile[]; readonly total: number } {
    if (searched.words?.length === 0) return { files: [], total: 0 };
    const ofMessage = and(
      eq(chatMessages.familyId, chatMessageFiles.familyId),
      eq(chatMessages.id, chatMessageFiles.messageId),
    );
    const found = and(
      eq(chatMessageFiles.familyId, familyId),
      eq(chatMessages.conversationId, searched.conversationId),
      isNull(chatMessages.deletedAt),
      searched.group === null ? undefined : inGroup(searched.group),
      searched.words === null ? undefined : textMatches(chatMessageFiles.name, searched.words),
    );
    const total = this.#db
      .select({ total: count() })
      .from(chatMessageFiles)
      .innerJoin(chatMessages, ofMessage)
      .where(found)
      .get();
    const rows = this.#db
      .select({
        file: chatMessageFiles,
        authorId: chatMessages.authorId,
        postedAt: chatMessages.createdAt,
      })
      .from(chatMessageFiles)
      .innerJoin(chatMessages, ofMessage)
      .where(
        and(
          after === null
            ? undefined
            : or(
                olderThan(after),
                and(eq(chatMessages.id, after.id), gt(chatMessageFiles.position, after.position)),
              ),
          found,
        ),
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id), asc(chatMessageFiles.position))
      .limit(limit)
      .all();
    return {
      files: rows.map(({ file, ...posted }) => ({ file: messageFileOf(file), ...posted })),
      total: total?.total ?? 0,
    };
  }

  findMessage(familyId: string, messageId: string): Message | undefined {
    const row = this.#db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.familyId, familyId), eq(chatMessages.id, messageId)))
      .get();
    return row === undefined ? undefined : messageOf(row);
  }

  addMessage(message: Message): void {
    this.#db.insert(chatMessages).values(messageRowOf(message)).run();
    this.#db
      .update(chatConversations)
      .set({ lastMessageAt: message.createdAt })
      .where(
        and(
          eq(chatConversations.familyId, message.familyId),
          eq(chatConversations.id, message.conversationId),
        ),
      )
      .run();
  }

  addFiles(files: readonly MessageFile[]): void {
    if (files.length === 0) return;
    this.#db.insert(chatMessageFiles).values(files.map(fileRowOf)).run();
  }

  fileIdsOfMessages(familyId: string, messages: MessagesOf): string[] {
    if ("messageIds" in messages && messages.messageIds.length === 0) return [];
    return this.#db
      .select({
        fileId: chatMessageFiles.fileId,
        thumbnailFileId: chatMessageFiles.thumbnailFileId,
        displayFileId: chatMessageFiles.displayFileId,
      })
      .from(chatMessageFiles)
      .where(this.#filesOf(familyId, messages))
      .all()
      .flatMap((row) =>
        [row.fileId, row.thumbnailFileId, row.displayFileId].filter((id) => id !== null),
      );
  }

  findFile(familyId: string, fileId: string): MessageFile | undefined {
    const row = this.#db
      .select()
      .from(chatMessageFiles)
      .where(and(eq(chatMessageFiles.familyId, familyId), eq(chatMessageFiles.fileId, fileId)))
      .get();
    return row === undefined ? undefined : messageFileOf(row);
  }

  holdsFile(familyId: string, fileId: string): boolean {
    const row = this.#db
      .select({ fileId: chatMessageFiles.fileId })
      .from(chatMessageFiles)
      .where(
        and(
          eq(chatMessageFiles.familyId, familyId),
          or(
            eq(chatMessageFiles.fileId, fileId),
            eq(chatMessageFiles.thumbnailFileId, fileId),
            eq(chatMessageFiles.displayFileId, fileId),
          ),
        ),
      )
      .get();
    return row !== undefined;
  }

  storageUse(familyId: string): AuthorStorageUse[] {
    return this.#storageUseOf(familyId, { wholeFamily: true });
  }

  filesSize(familyId: string, messages: MessagesOf): FilesSize {
    return this.#storageUseOf(familyId, messages).reduce(
      (size, author) => ({
        fileCount: size.fileCount + author.fileCount,
        bytes: size.bytes + author.bytes,
      }),
      { fileCount: 0, bytes: 0 },
    );
  }

  countMessages(familyId: string, messages: MessagesOf): number {
    const counted = this.#db
      .select({ messages: count() })
      .from(chatMessages)
      .where(and(this.#messagesWhere(familyId, messages), isNull(chatMessages.deletedAt)))
      .get();
    return counted?.messages ?? 0;
  }

  /** The messages' polls, options in their order and votes in the order given. */
  #pollsOf(familyId: string, messageIds: readonly string[]): Poll[] {
    const polls = this.#db
      .select()
      .from(chatPolls)
      .where(and(eq(chatPolls.familyId, familyId), inArray(chatPolls.messageId, [...messageIds])))
      .all();
    // Most pages have none.
    if (polls.length === 0) return [];
    const pollIds = polls.map((poll) => poll.messageId);
    const options = this.#db
      .select()
      .from(chatPollOptions)
      .where(
        and(eq(chatPollOptions.familyId, familyId), inArray(chatPollOptions.messageId, pollIds)),
      )
      .orderBy(asc(chatPollOptions.messageId), asc(chatPollOptions.position))
      .all();
    const votes = this.#db
      .select({ optionId: chatPollVotes.optionId, memberId: chatPollVotes.memberId })
      .from(chatPollVotes)
      .where(and(eq(chatPollVotes.familyId, familyId), inArray(chatPollVotes.messageId, pollIds)))
      // Given at the same time, the earlier row was given first.
      .orderBy(asc(chatPollVotes.createdAt), asc(sql`rowid`))
      .all();
    const optionsOf = Map.groupBy(options, (option) => option.messageId);
    const votesFor = Map.groupBy(votes, (vote) => vote.optionId);
    return polls.map(({ messageId, kind, several, closedBy, closedAt }) => ({
      messageId,
      kind,
      several,
      options: (optionsOf.get(messageId) ?? []).map(({ id, value }) => ({
        id,
        value,
        memberIds: (votesFor.get(id) ?? []).map((vote) => vote.memberId),
      })),
      closed: closedBy === null || closedAt === null ? null : { by: closedBy, at: closedAt },
    }));
  }

  /** The files of the messages and their bytes, by the author of their message. */
  #storageUseOf(familyId: string, messages: MessagesOf): AuthorStorageUse[] {
    // The copies' sizes are the storage port's, as a row copies only its original's. They add to
    // the bytes but not to the count, which is of the files members sent, as Settings › Files shows.
    const thumbnails = alias(storedFiles, "thumbnails");
    const displays = alias(storedFiles, "displays");
    return this.#db
      .select({
        memberId: chatMessages.authorId,
        bytes: sum(
          sql`${chatMessageFiles.size} + coalesce(${thumbnails.size}, 0) + coalesce(${displays.size}, 0)`,
        ).mapWith(Number),
        fileCount: count(),
      })
      .from(chatMessageFiles)
      .innerJoin(
        chatMessages,
        and(
          eq(chatMessages.familyId, chatMessageFiles.familyId),
          eq(chatMessages.id, chatMessageFiles.messageId),
        ),
      )
      .leftJoin(
        thumbnails,
        and(
          eq(thumbnails.familyId, chatMessageFiles.familyId),
          eq(thumbnails.id, chatMessageFiles.thumbnailFileId),
        ),
      )
      .leftJoin(
        displays,
        and(
          eq(displays.familyId, chatMessageFiles.familyId),
          eq(displays.id, chatMessageFiles.displayFileId),
        ),
      )
      .where(this.#filesOf(familyId, messages))
      .groupBy(chatMessages.authorId)
      .all();
  }

  editMessage(familyId: string, messageId: string, text: string, at: Date): void {
    this.#db
      .update(chatMessages)
      .set({ text, editedAt: at })
      .where(and(eq(chatMessages.familyId, familyId), eq(chatMessages.id, messageId)))
      .run();
  }

  deleteMessages(
    familyId: string,
    messages: MessagesOf,
    deletedBy: string,
    at: Date,
  ): DeletedMessages {
    const undeleted = and(this.#messagesWhere(familyId, messages), isNull(chatMessages.deletedAt));
    // The rows hanging on the messages first, while the selection, which may read their text, still
    // finds them.
    const ofThem = (
      table:
        | typeof chatMessageMentions
        | typeof chatMessageReactions
        | typeof chatMessagePins
        | typeof chatMessageFiles
        | typeof chatPollVotes
        | typeof chatPollOptions
        | typeof chatPolls,
    ) =>
      and(
        eq(table.familyId, familyId),
        inArray(
          table.messageId,
          this.#db.select({ id: chatMessages.id }).from(chatMessages).where(undeleted),
        ),
      );
    const mentioned = this.#db
      .delete(chatMessageMentions)
      .where(ofThem(chatMessageMentions))
      .returning({ messageId: chatMessageMentions.messageId })
      .all();
    const unpinned = this.#db
      .delete(chatMessagePins)
      .where(ofThem(chatMessagePins))
      .returning({ messageId: chatMessagePins.messageId })
      .all();
    this.#db.delete(chatMessageReactions).where(ofThem(chatMessageReactions)).run();
    this.#db.delete(chatMessageFiles).where(ofThem(chatMessageFiles)).run();
    this.#db.delete(chatPollVotes).where(ofThem(chatPollVotes)).run();
    this.#db.delete(chatPollOptions).where(ofThem(chatPollOptions)).run();
    const polls = this.#db
      .delete(chatPolls)
      .where(ofThem(chatPolls))
      .returning({ messageId: chatPolls.messageId, closedAt: chatPolls.closedAt })
      .all();
    const closedPolls = polls.filter((poll) => poll.closedAt !== null);
    const deleted = this.#db
      .update(chatMessages)
      .set({ text: "", deletedAt: at, deletedBy, linkModule: null, linkItemId: null })
      .where(undeleted)
      .returning({
        id: chatMessages.id,
        conversationId: chatMessages.conversationId,
        createdAt: chatMessages.createdAt,
      })
      .all();
    return {
      deleted,
      notifiedIds: [...new Set([...mentioned, ...closedPolls].map((row) => row.messageId))],
      unpinnedIds: unpinned.map((row) => row.messageId),
    };
  }

  removeFiles(familyId: string, messages: MessagesOf): ChangedMessage[] {
    const changed = this.#db
      .selectDistinct({
        id: chatMessages.id,
        conversationId: chatMessages.conversationId,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(
        chatMessageFiles,
        and(
          eq(chatMessageFiles.familyId, chatMessages.familyId),
          eq(chatMessageFiles.messageId, chatMessages.id),
        ),
      )
      .where(this.#messagesWhere(familyId, messages))
      .all();
    this.#db.delete(chatMessageFiles).where(this.#filesOf(familyId, messages)).run();
    return changed;
  }

  replaceMentions(
    familyId: string,
    conversationId: string,
    messageId: string,
    memberIds: readonly string[],
  ): void {
    this.#db
      .delete(chatMessageMentions)
      .where(
        and(
          eq(chatMessageMentions.familyId, familyId),
          eq(chatMessageMentions.messageId, messageId),
        ),
      )
      .run();
    if (memberIds.length === 0) return;
    // Inserted in the order first mentioned, which the rowid keeps for reading them back.
    this.#db
      .insert(chatMessageMentions)
      .values(memberIds.map((memberId) => ({ familyId, conversationId, messageId, memberId })))
      .run();
  }

  addReaction(reaction: GivenReaction): boolean {
    const { changes } = this.#db
      .insert(chatMessageReactions)
      .values(reaction)
      .onConflictDoNothing()
      .run();
    return changes > 0;
  }

  removeReaction(familyId: string, messageId: string, memberId: string, emoji: string): boolean {
    const { changes } = this.#db
      .delete(chatMessageReactions)
      .where(
        and(
          eq(chatMessageReactions.familyId, familyId),
          eq(chatMessageReactions.messageId, messageId),
          eq(chatMessageReactions.memberId, memberId),
          eq(chatMessageReactions.emoji, emoji),
        ),
      )
      .run();
    return changes > 0;
  }

  pin(
    familyId: string,
    conversationId: string,
    messageId: string,
    pinnedBy: string,
    at: Date,
  ): boolean {
    const { changes } = this.#db
      .insert(chatMessagePins)
      .values({ familyId, conversationId, messageId, pinnedBy, pinnedAt: at })
      .onConflictDoNothing()
      .run();
    return changes > 0;
  }

  unpin(familyId: string, messageId: string): boolean {
    const { changes } = this.#db
      .delete(chatMessagePins)
      .where(and(eq(chatMessagePins.familyId, familyId), eq(chatMessagePins.messageId, messageId)))
      .run();
    return changes > 0;
  }

  listPinned(familyId: string, conversationId: string): Message[] {
    return (
      this.#db
        .select({ message: chatMessages })
        .from(chatMessagePins)
        .innerJoin(
          chatMessages,
          and(
            eq(chatMessages.familyId, chatMessagePins.familyId),
            eq(chatMessages.id, chatMessagePins.messageId),
          ),
        )
        .where(
          and(
            eq(chatMessagePins.familyId, familyId),
            eq(chatMessagePins.conversationId, conversationId),
          ),
        )
        // Pinned at the same time, the one pinned later is the later row.
        .orderBy(desc(chatMessagePins.pinnedAt), desc(sql`${chatMessagePins}.rowid`))
        .all()
        .map((row) => messageOf(row.message))
    );
  }

  addPoll(message: Message, { messageId, kind, several, options, closed }: Poll): void {
    const place = {
      familyId: message.familyId,
      conversationId: message.conversationId,
      messageId,
    };
    this.#db
      .insert(chatPolls)
      .values({
        ...place,
        kind,
        several,
        closedBy: closed?.by ?? null,
        closedAt: closed?.at ?? null,
      })
      .run();
    this.#db
      .insert(chatPollOptions)
      .values(options.map(({ id, value }, position) => ({ ...place, id, position, value })))
      .run();
  }

  findPoll(familyId: string, messageId: string): Poll | undefined {
    return this.#pollsOf(familyId, [messageId])[0];
  }

  replaceVote({ optionIds, at, ...voter }: GivenVote): boolean {
    const taken = this.#db
      .delete(chatPollVotes)
      .where(
        and(
          eq(chatPollVotes.familyId, voter.familyId),
          eq(chatPollVotes.messageId, voter.messageId),
          eq(chatPollVotes.memberId, voter.memberId),
          notInArray(chatPollVotes.optionId, [...optionIds]),
        ),
      )
      .run().changes;
    if (optionIds.length === 0) return taken > 0;
    const given = this.#db
      .insert(chatPollVotes)
      .values(optionIds.map((optionId) => ({ ...voter, optionId, createdAt: at })))
      // An option they keep stays where it was in the order voted.
      .onConflictDoNothing()
      .run().changes;
    return taken + given > 0;
  }

  closePoll(familyId: string, messageId: string, closedBy: string, at: Date): boolean {
    const { changes } = this.#db
      .update(chatPolls)
      .set({ closedBy, closedAt: at })
      .where(
        and(
          eq(chatPolls.familyId, familyId),
          eq(chatPolls.messageId, messageId),
          isNull(chatPolls.closedAt),
        ),
      )
      .run();
    return changes > 0;
  }

  detailsOf(familyId: string, messages: readonly Message[]): MessageDetailRows {
    const messageIds = messages.map((message) => message.id);
    const repliedToIds = [...new Set(messages.flatMap((message) => message.replyToId ?? []))];
    // The page's files and those of the messages it quotes, in one query.
    const fileMessageIds = [...new Set([...messageIds, ...repliedToIds])];
    return {
      mentions: this.#db
        .select({
          messageId: chatMessageMentions.messageId,
          memberId: chatMessageMentions.memberId,
        })
        .from(chatMessageMentions)
        .where(
          and(
            eq(chatMessageMentions.familyId, familyId),
            inArray(chatMessageMentions.messageId, messageIds),
          ),
        )
        .orderBy(asc(sql`rowid`))
        .all(),
      reactions: this.#db
        .select()
        .from(chatMessageReactions)
        .where(
          and(
            eq(chatMessageReactions.familyId, familyId),
            inArray(chatMessageReactions.messageId, messageIds),
          ),
        )
        // Given at the same time, the earlier row was given first.
        .orderBy(asc(chatMessageReactions.createdAt), asc(sql`rowid`))
        .all(),
      pins: this.#db
        .select({
          messageId: chatMessagePins.messageId,
          pinnedBy: chatMessagePins.pinnedBy,
          pinnedAt: chatMessagePins.pinnedAt,
        })
        .from(chatMessagePins)
        .where(
          and(
            eq(chatMessagePins.familyId, familyId),
            inArray(chatMessagePins.messageId, messageIds),
          ),
        )
        .all(),
      repliedTo:
        repliedToIds.length === 0
          ? []
          : this.#db
              .select()
              .from(chatMessages)
              .where(
                and(eq(chatMessages.familyId, familyId), inArray(chatMessages.id, repliedToIds)),
              )
              .all()
              .map(messageOf),
      files: this.#db
        .select()
        .from(chatMessageFiles)
        .where(
          and(
            eq(chatMessageFiles.familyId, familyId),
            inArray(chatMessageFiles.messageId, fileMessageIds),
          ),
        )
        .orderBy(asc(chatMessageFiles.messageId), asc(chatMessageFiles.position))
        .all()
        .map(messageFileOf),
      polls: this.#pollsOf(familyId, messageIds),
    };
  }

  listNotifiedMessageIds(
    familyId: string,
    conversationId: string,
    filter: { readonly memberId?: string; readonly upTo?: MessagePlace } = {},
  ): string[] {
    const { memberId, upTo } = filter;
    const mentioning = this.#db
      .selectDistinct({ messageId: chatMessageMentions.messageId })
      .from(chatMessageMentions)
      .innerJoin(
        chatMessages,
        and(
          eq(chatMessages.familyId, chatMessageMentions.familyId),
          eq(chatMessages.id, chatMessageMentions.messageId),
        ),
      )
      .where(
        and(
          eq(chatMessageMentions.familyId, familyId),
          eq(chatMessageMentions.conversationId, conversationId),
          memberId === undefined ? undefined : eq(chatMessageMentions.memberId, memberId),
          upTo === undefined ? undefined : atOrBefore(upTo),
        ),
      )
      .all();
    const withClosedPoll = this.#db
      .select({ messageId: chatPolls.messageId })
      .from(chatPolls)
      .innerJoin(
        chatMessages,
        and(
          eq(chatMessages.familyId, chatPolls.familyId),
          eq(chatMessages.id, chatPolls.messageId),
        ),
      )
      .where(
        and(
          eq(chatPolls.familyId, familyId),
          eq(chatPolls.conversationId, conversationId),
          isNotNull(chatPolls.closedAt),
          upTo === undefined ? undefined : atOrBefore(upTo),
        ),
      )
      .all();
    // A poll mentions nobody, so no message is in both.
    return [...mentioning, ...withClosedPoll].map((row) => row.messageId);
  }

  findForMember(memberId: string, conversationId: string): Conversation | undefined {
    const familyId = this.#familyOf(memberId);
    return familyId === undefined ? undefined : this.find(familyId, conversationId);
  }

  findMessageForMember(memberId: string, messageId: string): Message | undefined {
    const familyId = this.#familyOf(memberId);
    return familyId === undefined ? undefined : this.findMessage(familyId, messageId);
  }

  addedAtOf(familyId: string, conversationId: string, memberId: string): Date | undefined {
    return this.#db
      .select({ addedAt: chatConversationMembers.addedAt })
      .from(chatConversationMembers)
      .where(
        and(
          eq(chatConversationMembers.familyId, familyId),
          eq(chatConversationMembers.conversationId, conversationId),
          eq(chatConversationMembers.memberId, memberId),
        ),
      )
      .get()?.addedAt;
  }

  findReadPosition(
    familyId: string,
    conversationId: string,
    memberId: string,
  ): ReadPosition | undefined {
    return this.#db
      .select()
      .from(chatReadPositions)
      .where(
        and(
          eq(chatReadPositions.familyId, familyId),
          eq(chatReadPositions.conversationId, conversationId),
          eq(chatReadPositions.memberId, memberId),
        ),
      )
      .get();
  }

  listReadPositions(familyId: string, conversationId: string): ReadPosition[] {
    return this.#db
      .select()
      .from(chatReadPositions)
      .where(
        and(
          eq(chatReadPositions.familyId, familyId),
          eq(chatReadPositions.conversationId, conversationId),
        ),
      )
      .all();
  }

  saveReadPosition(position: ReadPosition): void {
    const { messageId, messageCreatedAt, updatedAt } = position;
    this.#db
      .insert(chatReadPositions)
      .values(position)
      .onConflictDoUpdate({
        target: [chatReadPositions.conversationId, chatReadPositions.memberId],
        set: { messageId, messageCreatedAt, updatedAt },
      })
      .run();
  }

  deleteReadPositionsOf(familyId: string, memberId: string): string[] {
    return this.#db
      .delete(chatReadPositions)
      .where(
        and(eq(chatReadPositions.familyId, familyId), eq(chatReadPositions.memberId, memberId)),
      )
      .returning({ conversationId: chatReadPositions.conversationId })
      .all()
      .map((row) => row.conversationId);
  }

  unreadOf(
    familyId: string,
    conversationId: string,
    memberId: string,
    start: UnreadStart,
  ): UnreadSummary {
    const unread = and(
      eq(chatMessages.familyId, familyId),
      eq(chatMessages.conversationId, conversationId),
      ne(chatMessages.authorId, memberId),
      isNull(chatMessages.deletedAt),
      afterStart(start),
    );
    const counted = this.#db.select({ unread: count() }).from(chatMessages).where(unread).get();
    const first = this.#db
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(unread)
      .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
      .limit(1)
      .get();
    return { unreadCount: counted?.unread ?? 0, firstUnreadMessageId: first?.id ?? null };
  }

  /** The member's family, from accounts' members table, which notification delivery asks by. */
  #familyOf(memberId: string): string | undefined {
    return this.#db.get<{ family_id: string } | undefined>(
      sql`SELECT family_id FROM members WHERE id = ${memberId}`,
    )?.family_id;
  }

  /** The family's conversations matching `condition`, each with its members. */
  #conversations(familyId: string, condition: SQL | undefined): Conversation[] {
    const rows = this.#db
      .select()
      .from(chatConversations)
      .where(and(eq(chatConversations.familyId, familyId), condition))
      .all();
    if (rows.length === 0) return [];
    const memberships = this.#db
      .select({
        conversationId: chatConversationMembers.conversationId,
        memberId: chatConversationMembers.memberId,
      })
      .from(chatConversationMembers)
      .where(
        and(
          eq(chatConversationMembers.familyId, familyId),
          inArray(
            chatConversationMembers.conversationId,
            rows.map((row) => row.id),
          ),
        ),
      )
      // In the order they were added: a room's maker first, then those picked with it.
      .orderBy(asc(chatConversationMembers.addedAt), asc(sql`rowid`))
      .all();
    const pinCounts = this.#db
      .select({ conversationId: chatMessagePins.conversationId, pinned: count() })
      .from(chatMessagePins)
      .where(
        and(
          eq(chatMessagePins.familyId, familyId),
          inArray(
            chatMessagePins.conversationId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .groupBy(chatMessagePins.conversationId)
      .all();
    const pinnedCountOf = new Map(pinCounts.map((row) => [row.conversationId, row.pinned]));
    const lastMessageOfConversation = new Map(
      this.#lastMessages(
        familyId,
        rows.map((row) => row.id),
      ).map(({ conversationId, fileCount, linkModule, linkItemId, ...message }) => [
        conversationId,
        lastMessageOf({ ...message, link: linkOf(linkModule, linkItemId) }, fileCount),
      ]),
    );
    const membersOf = new Map<string, string[]>();
    for (const { conversationId, memberId } of memberships) {
      const memberIds = membersOf.get(conversationId) ?? [];
      memberIds.push(memberId);
      membersOf.set(conversationId, memberIds);
    }
    return rows.map((row) =>
      conversationOf(
        row,
        membersOf.get(row.id) ?? [],
        pinnedCountOf.get(row.id) ?? 0,
        lastMessageOfConversation.get(row.id) ?? null,
      ),
    );
  }

  /**
   * Each conversation's newest message that isn't deleted, newest by `(created_at, id)` as a page
   * orders them, with how many files it carries and its link: one query for them all, ranking each
   * conversation's messages with a window function. A conversation with none left has no row.
   */
  #lastMessages(familyId: string, conversationIds: readonly string[]) {
    const ranked = this.#db
      .select({
        id: chatMessages.id,
        conversationId: chatMessages.conversationId,
        authorId: chatMessages.authorId,
        text: chatMessages.text,
        createdAt: chatMessages.createdAt,
        linkModule: chatMessages.linkModule,
        linkItemId: chatMessages.linkItemId,
        rank: sql<number>`row_number() over (partition by ${chatMessages.conversationId} order by ${chatMessages.createdAt} desc, ${chatMessages.id} desc)`.as(
          "rank",
        ),
      })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.familyId, familyId),
          inArray(chatMessages.conversationId, [...conversationIds]),
          isNull(chatMessages.deletedAt),
        ),
      )
      .as("ranked");
    return this.#db
      .select({
        id: ranked.id,
        conversationId: ranked.conversationId,
        authorId: ranked.authorId,
        text: ranked.text,
        createdAt: ranked.createdAt,
        linkModule: ranked.linkModule,
        linkItemId: ranked.linkItemId,
        fileCount:
          sql<number>`(select count(*) from ${chatMessageFiles} where ${chatMessageFiles.familyId} = ${familyId} and ${chatMessageFiles.messageId} = ${ranked.id})`.mapWith(
            Number,
          ),
      })
      .from(ranked)
      .where(eq(ranked.rank, 1))
      .all();
  }

  /** The family's messages given, as a condition on the messages' table. */
  #messagesWhere(familyId: string, messages: MessagesOf): SQL | undefined {
    const family = eq(chatMessages.familyId, familyId);
    if ("messageIds" in messages) return and(family, inArray(chatMessages.id, messages.messageIds));
    if ("conversationId" in messages) {
      return and(family, eq(chatMessages.conversationId, messages.conversationId));
    }
    if ("wholeFamily" in messages) return family;
    return and(
      family,
      lt(chatMessages.createdAt, messages.postedBefore),
      isNull(chatMessages.deletedAt),
      messages.filesAlone === true
        ? and(eq(chatMessages.text, ""), isNull(chatMessages.linkModule))
        : undefined,
    );
  }

  /** The ids of the family's messages given, as a subquery. */
  #messageIdsWhere(familyId: string, messages: MessagesOf) {
    return this.#db
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(this.#messagesWhere(familyId, messages));
  }

  /** The file rows of the family's messages given, as a condition on the files' table. */
  #filesOf(familyId: string, messages: MessagesOf): SQL | undefined {
    return and(
      eq(chatMessageFiles.familyId, familyId),
      "wholeFamily" in messages
        ? undefined
        : inArray(chatMessageFiles.messageId, this.#messageIdsWhere(familyId, messages)),
    );
  }

  /** The ids of the conversations the member is in, as a subquery. */
  #membershipsOf(familyId: string, memberId: string) {
    return this.#db
      .select({ id: chatConversationMembers.conversationId })
      .from(chatConversationMembers)
      .where(
        and(
          eq(chatConversationMembers.familyId, familyId),
          eq(chatConversationMembers.memberId, memberId),
        ),
      );
  }

  #insertMembers(conversation: Conversation, memberIds: readonly string[]): void {
    if (memberIds.length === 0) return;
    const { familyId, id: conversationId, createdBy, createdAt } = conversation;
    if (createdBy === null) throw new Error("A conversation with members has a maker");
    this.#db
      .insert(chatConversationMembers)
      .values(
        memberIds.map((memberId) => ({
          familyId,
          conversationId,
          memberId,
          addedBy: createdBy,
          addedAt: createdAt,
        })),
      )
      .run();
  }

  /** Marks the conversation's name or members as changed now. */
  #touch(familyId: string, conversationId: string, at: Date): void {
    this.#db
      .update(chatConversations)
      .set({ updatedAt: at })
      .where(
        and(eq(chatConversations.familyId, familyId), eq(chatConversations.id, conversationId)),
      )
      .run();
  }
}

/** Messages at or before the place: earlier, or as early with an id no higher. */
function atOrBefore(place: MessagePlace): SQL | undefined {
  return or(
    lt(chatMessages.createdAt, place.createdAt),
    and(eq(chatMessages.createdAt, place.createdAt), lte(chatMessages.id, place.id)),
  );
}

/**
 * Messages after where unread starts: later, or, after a position's message, as early with a
 * higher id; a start with no message counts every message of its moment as read.
 */
function afterStart(start: UnreadStart): SQL | undefined {
  if (start.id === null) return gt(chatMessages.createdAt, start.createdAt);
  return or(
    gt(chatMessages.createdAt, start.createdAt),
    and(eq(chatMessages.createdAt, start.createdAt), gt(chatMessages.id, start.id)),
  );
}

/** Messages older than the cursor: earlier, or as early with a lower id. */
function olderThan(before: MessageCursor): SQL | undefined {
  return or(
    lt(chatMessages.createdAt, before.createdAt),
    and(eq(chatMessages.createdAt, before.createdAt), lt(chatMessages.id, before.id)),
  );
}

function newerThan(after: MessageCursor): SQL | undefined {
  return or(
    gt(chatMessages.createdAt, after.createdAt),
    and(eq(chatMessages.createdAt, after.createdAt), gt(chatMessages.id, after.id)),
  );
}

/** The text has every word at the start of one of its own, by platform/search/word-match.ts. */
function textMatches(text: SQLWrapper, words: readonly string[]): SQL {
  return sql`text_matches(${text}, ${words.join(" ")})`;
}

/** The files of the group, told apart by the rule of `fileKindOf` in domain/file-kind.ts. */
function inGroup(group: FileGroup): SQL {
  const isPhotoOrVideo = sql`(${isOfType("video")} OR (NOT ${isOfType("audio")} AND ${chatMessageFiles.thumbnailFileId} IS NOT NULL))`;
  return group === "photos-and-videos" ? isPhotoOrVideo : sql`NOT ${isPhotoOrVideo}`;
}

function isOfType(type: "video" | "audio"): SQL {
  const mediaType = sql`lower(trim(${chatMessageFiles.mediaType}))`;
  return sql`(${mediaType} GLOB ${`${type}/?*`} AND ${mediaType} NOT GLOB ${`${type}/*[/ ]*`})`;
}

type MessageRow = typeof chatMessages.$inferSelect;

function messageOf(row: MessageRow): Message {
  const { linkModule, linkItemId, ...message } = row;
  return { ...message, link: linkOf(linkModule, linkItemId) };
}

function messageRowOf({ link, ...message }: Message): MessageRow {
  return { ...message, linkModule: link?.module ?? null, linkItemId: link?.itemId ?? null };
}

/** A message's link from its two columns, which are both set or both null. */
function linkOf(module: string | null, itemId: string | null): MessageLink | null {
  return module === null || itemId === null ? null : { module, itemId };
}

type MessageFileRow = typeof chatMessageFiles.$inferSelect;

function messageFileOf(row: MessageFileRow): MessageFile {
  const { fileId, thumbnailFileId, displayFileId, width, height, ...file } = row;
  const copies =
    thumbnailFileId === null || displayFileId === null || width === null || height === null
      ? null
      : { thumbnailId: thumbnailFileId, displayId: displayFileId, width, height };
  return { ...file, id: fileId, copies };
}

function fileRowOf({ id, copies, ...file }: MessageFile): MessageFileRow {
  return {
    ...file,
    fileId: id,
    thumbnailFileId: copies?.thumbnailId ?? null,
    displayFileId: copies?.displayId ?? null,
    width: copies?.width ?? null,
    height: copies?.height ?? null,
  };
}

function rowOf(conversation: Conversation, directKey: string | null): ConversationRow {
  const {
    memberIds: _memberIds,
    pinnedCount: _pinnedCount,
    lastMessage: _lastMessage,
    ...row
  } = conversation;
  return { ...row, directKey };
}

function conversationOf(
  row: ConversationRow,
  memberIds: readonly string[],
  pinnedCount: number,
  lastMessage: LastMessage | null,
): Conversation {
  const { directKey: _directKey, ...conversation } = row;
  return { ...conversation, memberIds, pinnedCount, lastMessage };
}

/**
 * Deletes every chat row of the family through `db`, the platform's open transaction: read
 * positions, files, mentions, reactions, pins and polls, then messages and memberships, for their
 * foreign keys. Answers the ids of the files, which the platform deletes in the same transaction.
 */
export function deleteChatData(db: Db, familyId: string): string[] {
  const fileIds = new SqliteChatRepository(db).fileIdsOfMessages(familyId, { wholeFamily: true });
  db.delete(chatReadPositions).where(eq(chatReadPositions.familyId, familyId)).run();
  db.delete(chatMessageFiles).where(eq(chatMessageFiles.familyId, familyId)).run();
  db.delete(chatMessageMentions).where(eq(chatMessageMentions.familyId, familyId)).run();
  db.delete(chatMessageReactions).where(eq(chatMessageReactions.familyId, familyId)).run();
  db.delete(chatMessagePins).where(eq(chatMessagePins.familyId, familyId)).run();
  db.delete(chatPollVotes).where(eq(chatPollVotes.familyId, familyId)).run();
  db.delete(chatPollOptions).where(eq(chatPollOptions.familyId, familyId)).run();
  db.delete(chatPolls).where(eq(chatPolls.familyId, familyId)).run();
  db.delete(chatMessages).where(eq(chatMessages.familyId, familyId)).run();
  db.delete(chatConversationMembers).where(eq(chatConversationMembers.familyId, familyId)).run();
  db.delete(chatConversations).where(eq(chatConversations.familyId, familyId)).run();
  return fileIds;
}
