import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
