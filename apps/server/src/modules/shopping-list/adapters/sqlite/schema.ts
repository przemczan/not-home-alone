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
// as shared lists and items stay under their name (docs/modules/decisions/0012-removed-member-handler.md);
// their private lists, and their pins, are deleted.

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
    /**
     * `shared` (every member with view) or `private` (the owner alone); private only from the
     * start, and shared for good once shared (docs/shopping-list/decisions/0001-private-lists.md).
     */
    visibility: text("visibility", { enum: ["shared", "private"] })
      .notNull()
      .default("shared"),
    /** When the list was archived; null while it isn't. */
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("shopping_lists_family_idx").on(table.familyId, table.createdAt),
    index("shopping_lists_family_owner_idx").on(table.familyId, table.ownerId),
    check("shopping_lists_visibility_check", sql`${table.visibility} IN ('shared', 'private')`),
  ],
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
    /**
     * Whether a tick of the item already added to its history entry's times bought, so a re-tick
     * after an untick counts once (docs/shopping-list/decisions/0003-history-and-favourites.md).
     */
    countedInHistory: integer("counted_in_history", { mode: "boolean" }).notNull().default(false),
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

/** A member's pin on a list, which only that member sees; no row means not pinned. */
export const shoppingListPins = sqliteTable(
  "shopping_list_pins",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingLists.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    pinnedAt: integer("pinned_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.memberId] }),
    index("shopping_list_pins_family_member_idx").on(table.familyId, table.memberId),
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

/**
 * The family's history: one entry per item name, matched by `name_key` (the name trimmed, NFC and
 * lower case), grown by ticks on shared lists and dropped 12 months after its last buy
 * (docs/shopping-list/decisions/0003-history-and-favourites.md).
 */
export const shoppingHistory = sqliteTable(
  "shopping_history",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    nameKey: text("name_key").notNull(),
    /** The name as last ticked. */
    name: text("name").notNull(),
    category: text("category").notNull(),
    unit: text("unit"),
    /** The quantity last bought, in thousandths, as `shopping_items.quantity_thousandths`. */
    lastQuantityThousandths: integer("last_quantity_thousandths").notNull(),
    timesBought: integer("times_bought").notNull(),
    lastBoughtAt: integer("last_bought_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("shopping_history_family_name_key_unique").on(table.familyId, table.nameKey),
    index("shopping_history_family_last_bought_idx").on(table.familyId, table.lastBoughtAt),
    check("shopping_history_times_bought_check", sql`${table.timesBought} >= 1`),
    check("shopping_history_quantity_check", sql`${table.lastQuantityThousandths} > 0`),
  ],
);

/** The family's favourites, starred by hand, one per name key; each outlives its history entry. */
export const shoppingFavourites = sqliteTable(
  "shopping_favourites",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    nameKey: text("name_key").notNull(),
    /** The name as first starred. */
    name: text("name").notNull(),
    starredAt: integer("starred_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("shopping_favourites_family_name_key_unique").on(table.familyId, table.nameKey),
  ],
);

/**
 * The offline changes each member sent that the server applied: a tick's, untick's or edit's
 * `Idempotency-Key`, or an added item's id. A change sent again with an id kept here is not applied
 * twice; rows go 30 days after they were applied, as a device never sends a change that old
 * (docs/live-updates/decisions/0007-shopping-list-offline-queue.md).
 */
export const shoppingAppliedChanges = sqliteTable(
  "shopping_applied_changes",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    changeId: text("change_id").notNull(),
    appliedAt: integer("applied_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId, table.changeId] }),
    index("shopping_applied_changes_family_applied_idx").on(table.familyId, table.appliedAt),
  ],
);
