import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";
import { CHECKLIST_MAX_INDENT } from "../../domain/checklist-item.ts";
import { NOTE_COLOURS } from "../../domain/note.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; this module reaches accounts only through its index.ts, which loads the whole module
 * (and the contracts' build) into drizzle-kit. Not exported, so drizzle-kit never takes it for a
 * table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md). The member columns keep a removed member's id,
// as their shared notes stay under their name (docs/modules/decisions/0012-removed-member-handler.md).

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    /** Trimmed, up to 200 characters; empty when the note has text. */
    title: text("title").notNull(),
    /** Markdown, up to 100,000 characters; empty when the note has a title. */
    text: text("text").notNull(),
    /** Whether the family sees the note; only its owner does while it is private. */
    shared: integer("shared", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When the note was last saved, by `updated_by`; sharing it isn't a save. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    updatedBy: text("updated_by")
      .notNull()
      .references(() => membersTable.id),
    /** The same for every member; null for no colour. Changing it isn't a save. */
    colour: text("colour", { enum: NOTE_COLOURS }),
    /** 1 when made, one higher with each save of the title and text; checklist changes leave it. */
    version: integer("version").notNull().default(1),
  },
  (table) => [
    index("notes_family_updated_idx").on(table.familyId, table.updatedAt),
    index("notes_family_owner_idx").on(table.familyId, table.ownerId),
    check("notes_colour_check", sql`${table.colour} IS NULL OR ${colourIn(table.colour)}`),
  ],
);

/** One member's own folders, which no other member sees. */
export const noteFolders = sqliteTable(
  "note_folders",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** Trimmed, 1 to 40 characters; names may repeat. */
    name: text("name").notNull(),
    colour: text("colour", { enum: NOTE_COLOURS }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("note_folders_family_member_idx").on(table.familyId, table.memberId),
    check("note_folders_colour_check", colourIn(table.colour)),
  ],
);

/**
 * Each member's filing of a note: their folder, pin and archive. A row is made the first time the
 * member files, pins or archives the note; no row means No folder, not pinned, not archived. The
 * rows of a note made private stay, filtered out of reads, so they come back when it is shared
 * again.
 */
export const noteFilings = sqliteTable(
  "note_filings",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id),
    /** The member's own folder; null for No folder. */
    folderId: text("folder_id").references(() => noteFolders.id),
    pinnedAt: integer("pinned_at", { mode: "timestamp_ms" }),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("note_filings_family_member_note_idx").on(
      table.familyId,
      table.memberId,
      table.noteId,
    ),
    index("note_filings_family_note_idx").on(table.familyId, table.noteId),
    // An archived note is never pinned (docs/notes/spec.md, Folders, pins and archive).
    check(
      "note_filings_archived_unpinned_check",
      sql`${table.archivedAt} IS NULL OR ${table.pinnedAt} IS NULL`,
    ),
  ],
);

/** A note's checklist: its items, each saved on its own, outside the note's version check. */
export const noteChecklistItems = sqliteTable(
  "note_checklist_items",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id),
    /** Trimmed, 1 to 200 characters. */
    text: text("text").notNull(),
    /** 0 for none, up to the deepest indent the domain allows. */
    indent: integer("indent").notNull().default(0),
    /** 0 for the first; the note's items are numbered 0 to n-1. */
    position: integer("position").notNull(),
    /** Who ticked it; null, with `ticked_at`, while it isn't ticked. */
    tickedBy: text("ticked_by").references(() => membersTable.id),
    tickedAt: integer("ticked_at", { mode: "timestamp_ms" }),
    addedBy: text("added_by")
      .notNull()
      .references(() => membersTable.id),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    /** Who changed its text, indent or place last; a tick isn't a change. */
    updatedBy: text("updated_by")
      .notNull()
      .references(() => membersTable.id),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("note_checklist_items_family_note_idx").on(table.familyId, table.noteId, table.position),
    check(
      "note_checklist_items_ticked_check",
      sql`(${table.tickedBy} IS NULL) = (${table.tickedAt} IS NULL)`,
    ),
    check(
      "note_checklist_items_indent_check",
      sql`${table.indent} BETWEEN 0 AND ${sql.raw(String(CHECKLIST_MAX_INDENT))}`,
    ),
  ],
);

function colourIn(column: AnySQLiteColumn) {
  return sql`${column} IN (${sql.raw(NOTE_COLOURS.map((colour) => `'${colour}'`).join(", "))})`;
}
