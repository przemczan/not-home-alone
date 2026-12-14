import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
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
  },
  (table) => [
    index("notes_family_updated_idx").on(table.familyId, table.updatedAt),
    index("notes_family_owner_idx").on(table.familyId, table.ownerId),
  ],
);
