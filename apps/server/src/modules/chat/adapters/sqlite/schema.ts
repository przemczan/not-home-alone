import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; this module reaches accounts only through its index.ts, which loads the whole module
 * (and the contracts' build) into drizzle-kit. Not exported, so drizzle-kit never takes it for a
 * table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md). The member columns keep a removed member's id,
// as their messages and direct messages stay (docs/modules/decisions/0012-removed-member-handler.md).

/** The family's conversations: General, family rooms, private rooms and direct messages. */
export const chatConversations = sqliteTable(
  "chat_conversations",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    kind: text("kind", {
      enum: ["general", "family-room", "private-room", "direct"],
    }).notNull(),
    /** A room's name, trimmed, 1 to 80 characters; null for General and a direct message. */
    name: text("name"),
    /** Who made it; null for General, which the family gets on first use. */
    createdBy: text("created_by").references(() => membersTable.id),
    /** A direct message's two member ids, sorted, joined with `:`; null for any other kind. */
    directKey: text("direct_key"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When its name or members last changed. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** When its latest message was posted; null while it has none. */
    lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    // One General a family, made by whichever request needs it first.
    uniqueIndex("chat_conversations_family_general_idx")
      .on(table.familyId)
      .where(sql`${table.kind} = 'general'`),
    // One direct message a pair, whichever member starts it.
    uniqueIndex("chat_conversations_family_direct_key_idx")
      .on(table.familyId, table.directKey)
      .where(sql`${table.directKey} IS NOT NULL`),
    index("chat_conversations_family_kind_idx").on(table.familyId, table.kind),
    check(
      "chat_conversations_kind_check",
      sql`${table.kind} IN ('general', 'family-room', 'private-room', 'direct')`,
    ),
    // A room has a name of 1 to 80 characters; General and a direct message have none.
    check(
      "chat_conversations_name_check",
      sql`(${table.kind} IN ('family-room', 'private-room')) = (${table.name} IS NOT NULL) AND (${table.name} IS NULL OR length(${table.name}) BETWEEN 1 AND 80)`,
    ),
    check(
      "chat_conversations_created_by_check",
      sql`(${table.kind} = 'general') = (${table.createdBy} IS NULL)`,
    ),
    check(
      "chat_conversations_direct_key_check",
      sql`(${table.kind} = 'direct') = (${table.directKey} IS NOT NULL)`,
    ),
  ],
);

/**
 * The members of a private room or direct message; General and family rooms have none, as everyone
 * with view sees them. A direct message keeps a removed member's row, which closes it.
 */
export const chatConversationMembers = sqliteTable(
  "chat_conversation_members",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** Who added them: the conversation's maker for its first members. */
    addedBy: text("added_by")
      .notNull()
      .references(() => membersTable.id),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.memberId] }),
    index("chat_conversation_members_family_member_idx").on(table.familyId, table.memberId),
  ],
);

/** A conversation's messages; a deleted one stays, with no text, shown as Message deleted. */
export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    authorId: text("author_id")
      .notNull()
      .references(() => membersTable.id),
    /** Plain text, trimmed, 1 to 4,000 characters; empty once deleted. */
    text: text("text").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When its author last edited it; null if never. */
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    deletedBy: text("deleted_by").references(() => membersTable.id),
  },
  (table) => [
    // A page is newest first, from a cursor on (created_at, id).
    index("chat_messages_family_conversation_created_idx").on(
      table.familyId,
      table.conversationId,
      table.createdAt,
      table.id,
    ),
    // A deleted message keeps none of its text (docs/chat/decisions/0007-edit-and-delete.md).
    check(
      "chat_messages_deleted_text_check",
      sql`${table.deletedAt} IS NULL OR ${table.text} = ''`,
    ),
    check(
      "chat_messages_deleted_by_check",
      sql`(${table.deletedAt} IS NULL) = (${table.deletedBy} IS NULL)`,
    ),
  ],
);
