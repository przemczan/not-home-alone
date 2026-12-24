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
import { families, files } from "../../../../platform/database/schema.ts";
import { DOCUMENT_CATEGORIES } from "../../domain/document.ts";
import { REMINDER_CHOICES } from "../../domain/reminders.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below, as in notes'
 * schema. Not exported, so drizzle-kit never takes it for a table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`; dates are `YYYY-MM-DD`. Every index
// but the unique ones starts with `family_id` (docs/architecture/decisions/0010-family-key.md).
// The member columns keep a removed member's id, as what they shared stays under their name
// (docs/documents/decisions/0008-removed-owner.md).

export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    title: text("title").notNull(),
    /** One of the domain's categories, which it checks, so adding one needs no table rebuild. */
    category: text("category", { enum: DOCUMENT_CATEGORIES }).notNull(),
    /** Plain text; empty when it has none. */
    note: text("note").notNull(),
    /** Who sees it besides its owner; `chosen` has its members in `document_viewers`. */
    sharing: text("sharing", { enum: ["private", "family", "chosen"] }).notNull(),
    /** 1 when added, one higher with each edit or Renew; sharing and reminders leave it. */
    version: integer("version").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When it was last edited or renewed, by `updated_by`; sharing and reminders aren't an edit. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** Null for a document last changed before this was kept. */
    updatedBy: text("updated_by").references(() => membersTable.id),
  },
  (table) => [
    index("documents_family_idx").on(table.familyId),
    check("documents_sharing_check", sql`${table.sharing} IN ('private', 'family', 'chosen')`),
  ],
);

/**
 * One row per date a document has had, with its files in `document_files`. A Renew closes the
 * current one and opens another, so files never move (docs/documents/api.md, Tables).
 */
export const documentPeriods = sqliteTable(
  "document_periods",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id),
    /** 1 for the first, one higher with each Renew: the history's order. */
    number: integer("number").notNull(),
    /** The last day it is valid; null for no date. */
    expiresOn: text("expires_on"),
    /** Set together once a Renew replaced it; null for the current one. */
    renewedBy: text("renewed_by").references(() => membersTable.id),
    renewedAt: integer("renewed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    uniqueIndex("document_periods_document_number_idx").on(table.documentId, table.number),
    uniqueIndex("document_periods_current_idx")
      .on(table.documentId)
      .where(sql`${table.renewedAt} IS NULL`),
    index("document_periods_family_document_idx").on(table.familyId, table.documentId),
    check(
      "document_periods_renewed_check",
      sql`(${table.renewedBy} IS NULL) = (${table.renewedAt} IS NULL)`,
    ),
  ],
);

/**
 * Each period's files in their order: a stored file of the platform's storage port, whose name,
 * type and size are copied here, with a photo's WebP copies, which are stored files too.
 */
export const documentFiles = sqliteTable(
  "document_files",
  {
    fileId: text("file_id")
      .primaryKey()
      .references(() => files.id),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    periodId: text("period_id")
      .notNull()
      .references(() => documentPeriods.id),
    /** Where it shows among the period's files, from 0. */
    position: integer("position").notNull(),
    name: text("name").notNull(),
    /** What the server found the file to be, never what its uploader declared. */
    mediaType: text("media_type").notNull(),
    /** Bytes. */
    size: integer("size").notNull(),
    /** The member who added it, whose files Settings › Files counts it under. */
    addedBy: text("added_by")
      .notNull()
      .references(() => membersTable.id),
    /** A photo's copies and its upright original's size in pixels, set together; null for a PDF. */
    thumbnailFileId: text("thumbnail_file_id").references(() => files.id),
    displayFileId: text("display_file_id").references(() => files.id),
    width: integer("width"),
    height: integer("height"),
  },
  (table) => [
    uniqueIndex("document_files_period_position_idx").on(table.periodId, table.position),
    index("document_files_family_period_idx").on(table.familyId, table.periodId),
    // Whether a stored file is one of the copies, for the generic files route's `owns`.
    index("document_files_family_thumbnail_idx").on(table.familyId, table.thumbnailFileId),
    index("document_files_family_display_idx").on(table.familyId, table.displayFileId),
    check("document_files_position_check", sql`${table.position} BETWEEN 0 AND 9`),
  ],
);

/** The members chosen to see a document whose `sharing` is `chosen`; never its owner. */
export const documentViewers = sqliteTable(
  "document_viewers",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.memberId] }),
    index("document_viewers_family_document_idx").on(table.familyId, table.documentId),
  ],
);

/** How long before its date a document reminds, a row per choice; no rows for no reminders. */
export const documentReminders = sqliteTable(
  "document_reminders",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id),
    /** One of the domain's choices, which it checks, so adding one needs no table rebuild. */
    choice: text("choice", { enum: REMINDER_CHOICES }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.choice] }),
    index("document_reminders_family_document_idx").on(table.familyId, table.documentId),
  ],
);

/** The members picked to be reminded besides the owner, each of whom the document is shown to. */
export const documentRemindedMembers = sqliteTable(
  "document_reminded_members",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
  },
  (table) => [
    primaryKey({ columns: [table.documentId, table.memberId] }),
    index("document_reminded_members_family_document_idx").on(table.familyId, table.documentId),
  ],
);
