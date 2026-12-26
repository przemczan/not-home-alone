import { sql } from "drizzle-orm";
import {
  check,
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { families, files } from "../../../../platform/database/schema.ts";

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
    /** Plain text, trimmed, up to 4,000 characters; empty once deleted, or with files alone. */
    text: text("text").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When its author last edited it; null if never. */
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    deletedBy: text("deleted_by").references(() => membersTable.id),
    /**
     * The message it replies to, in the same conversation; set when posted, never edited. A deleted
     * message keeps its row, so this outlives it; only the conversation's delete takes both.
     */
    replyToId: text("reply_to_id").references((): AnySQLiteColumn => chatMessages.id, {
      onDelete: "set null",
    }),
    /**
     * Its link to another module's item (docs/chat/spec.md#links): the module's key and the item's
     * id, both set or both null, set when posted, never edited, and cleared once deleted. The pair
     * rule is kept in code, not by a CHECK: adding a table CHECK makes drizzle-kit rebuild the
     * table, which its foreign key to itself makes risky.
     */
    linkModule: text("link_module"),
    linkItemId: text("link_item_id"),
    /**
     * The key of the module that posted it as its author, such as Location's check-in; null for a
     * member's own post. Set when posted, never changed.
     */
    postedByModule: text("posted_by_module"),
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

/**
 * The members a message mentions who are told of it: active, in its audience, never its author.
 * Rebuilt from its text on every edit; a removed member's rows stay under their id.
 */
export const chatMessageMentions = sqliteTable(
  "chat_message_mentions",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .notNull()
      .references(() => chatMessages.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.memberId] }),
    index("chat_message_mentions_family_member_idx").on(table.familyId, table.memberId),
    index("chat_message_mentions_family_message_idx").on(table.familyId, table.messageId),
  ],
);

/** The reactions given to messages: several emoji a member, each once. */
export const chatMessageReactions = sqliteTable(
  "chat_message_reactions",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .notNull()
      .references(() => chatMessages.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** One emoji of the contracts' fixed set. */
    emoji: text("emoji").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.memberId, table.emoji] }),
    index("chat_message_reactions_family_message_idx").on(table.familyId, table.messageId),
  ],
);

/** The pinned messages, each pinned once, by whoever pinned it; no limit a conversation. */
export const chatMessagePins = sqliteTable(
  "chat_message_pins",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .primaryKey()
      .references(() => chatMessages.id),
    pinnedBy: text("pinned_by")
      .notNull()
      .references(() => membersTable.id),
    pinnedAt: integer("pinned_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    // The pins list is the latest pinned first.
    index("chat_message_pins_family_conversation_pinned_idx").on(
      table.familyId,
      table.conversationId,
      table.pinnedAt,
    ),
  ],
);

/**
 * The messages that are polls, the question being the message's text (docs/chat/spec.md, Polls). A
 * table of its own, so `chat_messages` stays as it is; a deleted message keeps none.
 */
export const chatPolls = sqliteTable(
  "chat_polls",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .primaryKey()
      .references(() => chatMessages.id),
    /** What its options are. */
    kind: text("kind", { enum: ["text", "days", "days-with-times"] }).notNull(),
    /** Whether a member may choose several options; otherwise one. */
    several: integer("several", { mode: "boolean" }).notNull(),
    /** Who closed it and when, both null while it takes votes; it never opens again. */
    closedBy: text("closed_by").references(() => membersTable.id),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("chat_polls_family_message_idx").on(table.familyId, table.messageId),
    check("chat_polls_kind_check", sql`${table.kind} IN ('text', 'days', 'days-with-times')`),
    check(
      "chat_polls_closed_check",
      sql`(${table.closedAt} IS NULL) = (${table.closedBy} IS NULL)`,
    ),
  ],
);

/** A poll's options, set when posted and never changed. */
export const chatPollOptions = sqliteTable(
  "chat_poll_options",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .notNull()
      .references(() => chatPolls.messageId),
    /** Where it shows in the poll, from 0: text as its author ordered it, days in time order. */
    position: integer("position").notNull(),
    /**
     * Text; a day, `YYYY-MM-DD`; or a day with a time, `YYYY-MM-DDTHH:mm`, on the family's clock,
     * kept as given, so changing the family's time zone doesn't move it.
     */
    value: text("value").notNull(),
  },
  (table) => [
    uniqueIndex("chat_poll_options_message_position_idx").on(table.messageId, table.position),
    index("chat_poll_options_family_message_idx").on(table.familyId, table.messageId),
  ],
);

/**
 * The members' votes, one a member and option. That a poll of one choice takes one a member is
 * kept in code, as only the poll's row says which it is.
 */
export const chatPollVotes = sqliteTable(
  "chat_poll_votes",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => chatConversations.id),
    messageId: text("message_id")
      .notNull()
      .references(() => chatPolls.messageId),
    optionId: text("option_id")
      .notNull()
      .references(() => chatPollOptions.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.optionId, table.memberId] }),
    index("chat_poll_votes_family_message_idx").on(table.familyId, table.messageId),
  ],
);

/**
 * Each member's read position in a conversation: the last message they read, which only moves
 * forward. Not kept on the membership, as General and family rooms have none. The message's time is
 * copied, so a position compares with messages on `(created_at, id)` without reading it.
 */
export const chatReadPositions = sqliteTable(
  "chat_read_positions",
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
    messageId: text("message_id")
      .notNull()
      .references(() => chatMessages.id),
    messageCreatedAt: integer("message_created_at", { mode: "timestamp_ms" }).notNull(),
    /** When the position last moved. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.memberId] }),
    index("chat_read_positions_family_member_idx").on(table.familyId, table.memberId),
  ],
);

/**
 * The files attached to messages, in the order attached. Each is a stored file the message's author
 * uploaded and the message claimed, or the original the server prepared from it, so it belongs to
 * one message; its name, type and size are the stored original's, copied from the storage port's
 * row, so a page reads them with its messages. An image's or a video's WebP copies are stored files
 * of the row too. A deleted message keeps none: its rows go and the storage port unlinks the files,
 * copies included.
 */
export const chatMessageFiles = sqliteTable(
  "chat_message_files",
  {
    fileId: text("file_id")
      .primaryKey()
      .references(() => files.id),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    messageId: text("message_id")
      .notNull()
      .references(() => chatMessages.id),
    /** Where it shows in the message, from 0. */
    position: integer("position").notNull(),
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    /** Bytes. */
    size: integer("size").notNull(),
    /** The WebP thumbnail the server made; null with no copies, as for a file kept as sent. */
    thumbnailFileId: text("thumbnail_file_id").references(() => files.id),
    /** The WebP display copy, set with the thumbnail. */
    displayFileId: text("display_file_id").references(() => files.id),
    /** The upright original's size in pixels, or the poster frame's for a video; set with the copies. */
    width: integer("width"),
    height: integer("height"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("chat_message_files_message_position_idx").on(table.messageId, table.position),
    index("chat_message_files_family_message_idx").on(table.familyId, table.messageId),
    // Whether a stored file is one of chat's copies, for the generic files route's `owns`.
    index("chat_message_files_family_thumbnail_idx").on(table.familyId, table.thumbnailFileId),
    index("chat_message_files_family_display_idx").on(table.familyId, table.displayFileId),
    check("chat_message_files_position_check", sql`${table.position} BETWEEN 0 AND 9`),
  ],
);
