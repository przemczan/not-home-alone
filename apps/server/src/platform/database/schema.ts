import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * The families of the instance, which every module table points to with its `family_id`
 * (docs/architecture/decisions/0010-family-key.md). An instance holds one now.
 */
export const families = sqliteTable("families", {
  id: text("id").primaryKey(),
  /** Milliseconds since the epoch, read as a `Date`. */
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Whether each module is switched on for a family (docs/modules/decisions/0003-switching-at-run-time.md).
 * No row means on, so a new instance and a module added later both start on (0005).
 */
export const moduleSwitches = sqliteTable(
  "module_switches",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    moduleKey: text("module_key").notNull(),
    switchedOn: integer("switched_on", { mode: "boolean" }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The admin who switched it last; no foreign key, as the platform sits below accounts. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.moduleKey] })],
);

/**
 * The stored files' details, one row per file in `<data>/files/<id>`, which the storage port writes
 * once and never changes (docs/architecture/decisions/0017-write-once-storage-port.md).
 */
export const files = sqliteTable(
  "files",
  {
    /** A random UUID, also the file's name in `<data>/files/`. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The name the member gave it, such as `receipt.pdf`. */
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    /** Bytes, as read from the file on disk. */
    size: integer("size").notNull(),
    /** The member who stored it; no foreign key, as the platform sits below accounts. */
    ownerMemberId: text("owner_member_id").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("files_family_id_idx").on(table.familyId)],
);

/**
 * Files whose row is deleted but which are still on disk: the storage port unlinks them later,
 * never while a snapshot holds it (0017). No foreign key to `files`, as that row is gone.
 */
export const fileDeletions = sqliteTable("file_deletions", {
  fileId: text("file_id").primaryKey(),
  familyId: text("family_id")
    .notNull()
    .references(() => families.id),
  /** Milliseconds since the epoch, read as a `Date`. */
  requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
});
