import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * The families of the instance, which every module table points to with its `family_id`
 * (docs/architecture/decisions/0010-family-key.md). An instance holds one now.
 */
export const families = sqliteTable("families", {
  id: text("id").primaryKey(),
  /** Milliseconds since the epoch, read as a `Date`. */
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});
