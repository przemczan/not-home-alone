import { and, asc, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { directKeyOf, type Conversation } from "../../domain/conversation.ts";
import type { Message } from "../../domain/message.ts";
import type { ChatRepository, MessageCursor } from "../../ports/chat-repository.ts";
import { chatConversationMembers, chatConversations, chatMessages } from "./schema.ts";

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
    this.#touch(familyId, conversationId, at);
  }

  deleteConversation(familyId: string, conversationId: string): void {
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
      .all();
  }

  findMessage(familyId: string, messageId: string): Message | undefined {
    return this.#db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.familyId, familyId), eq(chatMessages.id, messageId)))
      .get();
  }

  addMessage(message: Message): void {
    this.#db.insert(chatMessages).values(message).run();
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

  editMessage(familyId: string, messageId: string, text: string, at: Date): void {
    this.#db
      .update(chatMessages)
      .set({ text, editedAt: at })
      .where(and(eq(chatMessages.familyId, familyId), eq(chatMessages.id, messageId)))
      .run();
  }

  deleteMessage(familyId: string, messageId: string, deletedBy: string, at: Date): void {
    this.#db
      .update(chatMessages)
      .set({ text: "", deletedAt: at, deletedBy })
      .where(and(eq(chatMessages.familyId, familyId), eq(chatMessages.id, messageId)))
      .run();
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
    const membersOf = new Map<string, string[]>();
    for (const { conversationId, memberId } of memberships) {
      const memberIds = membersOf.get(conversationId) ?? [];
      memberIds.push(memberId);
      membersOf.set(conversationId, memberIds);
    }
    return rows.map((row) => conversationOf(row, membersOf.get(row.id) ?? []));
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

/** Messages older than the cursor: earlier, or as early with a lower id. */
function olderThan(before: MessageCursor): SQL | undefined {
  return or(
    lt(chatMessages.createdAt, before.createdAt),
    and(eq(chatMessages.createdAt, before.createdAt), lt(chatMessages.id, before.id)),
  );
}

function rowOf(conversation: Conversation, directKey: string | null): ConversationRow {
  const { memberIds: _memberIds, ...row } = conversation;
  return { ...row, directKey };
}

function conversationOf(row: ConversationRow, memberIds: readonly string[]): Conversation {
  const { directKey: _directKey, ...conversation } = row;
  return { ...conversation, memberIds };
}

/**
 * Deletes every chat row of the family through `db`, the platform's open transaction: messages and
 * memberships first, for their foreign keys.
 */
export function deleteChatData(db: Db, familyId: string): void {
  db.delete(chatMessages).where(eq(chatMessages.familyId, familyId)).run();
  db.delete(chatConversationMembers).where(eq(chatConversationMembers.familyId, familyId)).run();
  db.delete(chatConversations).where(eq(chatConversations.familyId, familyId)).run();
}
