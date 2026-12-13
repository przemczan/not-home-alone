import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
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
// as shared lists and items stay under their name (docs/modules/decisions/0012-removed-member-handler.md).
// Visibility and archiving come with private lists in a later part, defaulting to shared.

export const shoppingLists = sqliteTable(
  "shopping_lists",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Trimmed, 1–80 characters; two lists may share one. */
    name: text("name").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("shopping_lists_family_idx").on(table.familyId, table.createdAt)],
);

export const shoppingItems = sqliteTable(
  "shopping_items",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingLists.id),
    /** Trimmed, 1–120 characters; two items may share one. */
    name: text("name").notNull(),
    /**
     * How much to buy, in thousandths, so a decimal with up to 3 places is stored exactly
     * (1000 is 1, 500 is 0.5); the repository converts it at its edge.
     */
    quantityThousandths: integer("quantity_thousandths").notNull().default(1000),
    /** A unit key (docs/shopping-list/decisions/0002-item-fields.md), or null for none. */
    unit: text("unit"),
    /** A category key; `other` unless chosen. */
    category: text("category").notNull().default("other"),
    /** Trimmed, at most 500 characters; null for none. */
    note: text("note"),
    addedBy: text("added_by")
      .notNull()
      .references(() => membersTable.id),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    /** Who ticked it as bought; null, with `bought_at`, while it is not bought. */
    boughtBy: text("bought_by").references(() => membersTable.id),
    boughtAt: integer("bought_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("shopping_items_family_list_idx").on(table.familyId, table.listId),
    check(
      "shopping_items_bought_check",
      sql`(${table.boughtBy} IS NULL) = (${table.boughtAt} IS NULL)`,
    ),
    check("shopping_items_quantity_check", sql`${table.quantityThousandths} > 0`),
  ],
);

/**
 * The family's category order, one row per family; no row means the default order. Its keys are
 * a JSON array of category keys, each at most once; a key it lacks comes at the end when read.
 */
export const shoppingCategoryOrder = sqliteTable("shopping_category_order", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  categories: text("categories", { mode: "json" }).$type<string[]>().notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});
