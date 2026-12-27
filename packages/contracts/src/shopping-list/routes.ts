import { z } from "zod";
import { madeThroughFields } from "../made-through.ts";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const SHOPPING_LIST_MODULE_KEY = "shopping-list";

/** docs/shopping-list/spec.md, Lists and Items: names are trimmed, duplicates allowed. */
export const LIST_NAME_MAX_LENGTH = 80;
export const ITEM_NAME_MAX_LENGTH = 120;
export const ITEM_NOTE_MAX_LENGTH = 500;

/** An item's quantity: a positive decimal with at most 3 places, stored exactly. */
export const QUANTITY_DECIMAL_PLACES = 3;
export const QUANTITY_MAX = 9999;
export const DEFAULT_QUANTITY = 1;

/** How many names one quick add takes. */
export const QUICK_ADD_MAX_NAMES = 50;

/** How many items one clear of bought items names; a client with more sends several clears. */
export const CLEAR_BOUGHT_MAX_ITEMS = 1000;

/**
 * The fixed categories, as stable keys; their labels come from the translations. Their order here
 * is the family's order until a member changes it.
 */
export const CATEGORY_KEYS = [
  "produce",
  "dairy",
  "meat-seafood",
  "bakery",
  "frozen",
  "pantry",
  "beverages",
  "snacks",
  "household",
  "personal-care",
  "other",
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

/** The category a new or quick-added item takes. */
export const DEFAULT_CATEGORY: CategoryKey = "other";

/** The fixed units, as stable keys; their labels come from the translations. */
export const UNIT_KEYS = [
  "pieces",
  "pack",
  "bag",
  "can",
  "bottle",
  "jar",
  "g",
  "dag",
  "kg",
  "ml",
  "l",
] as const;

export type UnitKey = (typeof UNIT_KEYS)[number];

export const listIdSchema = z.uuid().describe("The list's id.");
export const itemIdSchema = z.uuid().describe("The item's id.");
const memberIdSchema = z.uuid();

export const listNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(LIST_NAME_MAX_LENGTH)
  .describe("The list's name, 1–80 characters once trimmed; two lists may share one.");

export const itemNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ITEM_NAME_MAX_LENGTH)
  .describe("The item's name, 1–120 characters once trimmed; two items may share one.");

export const categoryKeySchema = z
  .enum(CATEGORY_KEYS)
  .describe("The item's category, as a stable key; the label comes from the translations.");

export const unitKeySchema = z
  .enum(UNIT_KEYS)
  .describe("The quantity's unit, as a stable key; the label comes from the translations.");

export const quantitySchema = z
  .number()
  .positive()
  .max(QUANTITY_MAX)
  .multipleOf(10 ** -QUANTITY_DECIMAL_PLACES)
  .describe("How much to buy: a positive decimal with at most 3 places, up to 9999.");

export const itemNoteSchema = z
  .string()
  .trim()
  .max(ITEM_NOTE_MAX_LENGTH)
  .describe("A note on the item, at most 500 characters once trimmed; an empty note is none.");

export const shoppingListSchema = z
  .strictObject({
    id: listIdSchema,
    name: z.string().describe("The list's name."),
    ownerId: memberIdSchema.describe("The member who made the list."),
    createdAt: z.iso.datetime().describe("When the list was made."),
    openItemCount: z.int().min(0).describe("How many of its items are not bought yet."),
    boughtItemCount: z
      .int()
      .min(0)
      .describe("How many of its items are bought and not yet cleared."),
    private: z
      .boolean()
      .describe("Whether only its owner sees it; a private list can be shared, never the reverse."),
    archivedAt: z.iso
      .datetime()
      .nullable()
      .describe(
        "When the list was archived, or null while it isn't; an archived list is read-only.",
      ),
    pinned: z.boolean().describe("Whether the caller pinned the list; each member pins their own."),
  })
  .describe("A list, shared with the family or private to its owner.");

export type ShoppingList = z.infer<typeof shoppingListSchema>;

export const shoppingItemSchema = z
  .strictObject({
    id: itemIdSchema,
    name: z.string().describe("The item's name."),
    quantity: quantitySchema,
    unit: unitKeySchema.nullable().describe("The quantity's unit, or null for none."),
    category: categoryKeySchema,
    note: z.string().nullable().describe("A note on the item, or null for none."),
    addedBy: memberIdSchema.describe("The member who added the item."),
    addedAt: z.iso.datetime().describe("When the item was added."),
    boughtBy: memberIdSchema
      .nullable()
      .describe("The member who ticked the item as bought, or null while it is not bought."),
    boughtAt: z.iso.datetime().nullable().describe("When it was ticked, or null."),
    ...madeThroughFields,
  })
  .describe("An item on a list.");

export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

export const shoppingListDetailsSchema = z
  .strictObject({
    list: shoppingListSchema,
    items: z
      .array(shoppingItemSchema)
      .describe(
        "Items not bought yet first, by the family's category order, then oldest added first; then bought ones, last bought first.",
      ),
  })
  .describe("A list with its items.");

export type ShoppingListDetails = z.infer<typeof shoppingListDetailsSchema>;

export const shoppingCategoryOrderSchema = z
  .strictObject({
    categories: z
      .array(categoryKeySchema)
      .describe("Every category key once, in the order unbought items are grouped by."),
  })
  .describe("The family's category order.");

export type ShoppingCategoryOrder = z.infer<typeof shoppingCategoryOrderSchema>;

/** docs/live-updates/spec.md › Offline shopping list: how long the server remembers a change it applied. */
export const APPLIED_CHANGE_RETENTION_DAYS = 30;

/** The id a device makes for an item it adds, so a repeated add makes no second item. */
export const newItemIdSchema = z
  .uuid()
  .describe(
    "The item's id, made by the caller so a repeat is safe: an add with an id the family already has adds nothing and answers that item, or `not-found` once the item it added is gone. Made by the server when left out.",
  );

/**
 * The header a tick, untick or edit carries so a repeat is safe: a change whose key was applied
 * in the last 30 days is not applied again.
 */
export const idempotencyKeyHeaderSchema = z.object({
  "idempotency-key": z
    .uuid()
    .optional()
    .describe(
      "A uuid the caller makes for the change. A change with a key the caller sent in the last 30 days is not applied again: it answers the item as it is now, with no live event, or `not-found` once the item is gone.",
    ),
});

const newItemSchema = z
  .strictObject({
    id: newItemIdSchema.optional(),
    name: itemNameSchema,
    quantity: quantitySchema.optional().describe("How much to buy; 1 when left out."),
    unit: unitKeySchema.nullable().optional().describe("The quantity's unit; none when left out."),
    category: categoryKeySchema.optional().describe("The item's category; `other` when left out."),
    note: itemNoteSchema.nullable().optional().describe("A note on the item; none when left out."),
  })
  .describe("The new item.");

const itemChangesSchema = z
  .strictObject({
    name: itemNameSchema.optional(),
    quantity: quantitySchema.optional(),
    unit: unitKeySchema.nullable().optional().describe("The quantity's unit, or null to clear it."),
    category: categoryKeySchema.optional(),
    note: itemNoteSchema.nullable().optional().describe("A note on the item, or null to clear it."),
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    message: "Give at least one field to change.",
  })
  .describe("The fields to change, at least one; a field left out stays as it is.");

export type ShoppingItemChanges = z.infer<typeof itemChangesSchema>;

export const historyEntryIdSchema = z.uuid().describe("The history entry's id.");
export const favouriteIdSchema = z.uuid().describe("The favourite's id.");

export const shoppingFavouriteSchema = z
  .strictObject({
    id: favouriteIdSchema,
    name: z.string().describe("The favourite's name, as it was starred."),
    starredAt: z.iso.datetime().describe("When it was first starred."),
  })
  .describe("A name the family starred; one set for the whole family.");

export type ShoppingFavourite = z.infer<typeof shoppingFavouriteSchema>;

export const shoppingSuggestionSchema = z
  .strictObject({
    historyId: historyEntryIdSchema
      .nullable()
      .describe("The history entry's id, or null for a favourite never bought on a shared list."),
    favouriteId: favouriteIdSchema
      .nullable()
      .describe("The favourite's id, or null when the name isn't starred."),
    name: z.string().describe("The name, as last ticked, or as starred when never ticked."),
    category: categoryKeySchema.describe(
      "The category last bought with, or `other` when never bought with one.",
    ),
    unit: unitKeySchema.nullable().describe("The unit last bought with, or null for none."),
    lastQuantity: quantitySchema
      .nullable()
      .describe("The quantity last bought, or null when never bought."),
    timesBought: z
      .int()
      .min(0)
      .describe("How many items of this name were ticked on shared lists; 0 when never."),
    lastBoughtAt: z.iso
      .datetime()
      .nullable()
      .describe("When it was last bought on a shared list, or null when never."),
    favourite: z.boolean().describe("Whether the family starred the name."),
  })
  .describe(
    "A name to suggest while adding an item: a history entry, a favourite, or both, matched by name trimmed and whatever the case.",
  );

export type ShoppingSuggestion = z.infer<typeof shoppingSuggestionSchema>;

const listParams = z.strictObject({ listId: listIdSchema });
const itemParams = z.strictObject({ itemId: itemIdSchema });

/** Said on every route of one list or item: a private list never shows that it exists. */
const PRIVATE_LIST_NOT_FOUND =
  "A private list, and its items, are `not-found` to anyone but its owner.";

/** Said on every route that takes an `Idempotency-Key`. */
const REPEATED_CHANGE =
  "With an `Idempotency-Key` the caller already sent, nothing changes again: it answers the item as it is now.";

/** Said on every route that changes a list's items or name. */
const ARCHIVED_LIST_REFUSES = "On an archived list it is `list-archived`.";

/** Lists and their items (docs/shopping-list/spec.md). */
export const shoppingListRoutes = {
  listShoppingLists: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/lists",
    operationId: "listShoppingLists",
    description:
      "Lists the family's shopping lists the caller sees, oldest first, each with its open item count and the caller's own pin. Archived lists are included; another member's private lists are not. An integration session sees shared lists only, none of them pinned.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    openToConnections: true,
    responses: {
      200: z
        .strictObject({
          lists: z
            .array(shoppingListSchema)
            .describe("Every list of the family the caller sees, oldest first."),
        })
        .describe("The family's shopping lists."),
    },
  }),
  createShoppingList: defineRoute({
    method: "post",
    path: "/api/v1/shopping-list/lists",
    operationId: "createShoppingList",
    description:
      "Makes a list, owned by the caller: shared with the family, or private to the caller when `private` is true.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      body: z
        .strictObject({
          name: listNameSchema,
          private: z
            .boolean()
            .optional()
            .describe("Whether only the caller sees the list; shared when left out."),
        })
        .describe("The new list."),
    },
    responses: { 201: shoppingListSchema.describe("The list made.") },
  }),
  getShoppingList: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/lists/:listId",
    operationId: "getShoppingList",
    description: `Gives a list with its items; a list of another family is \`not-found\`. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    openToConnections: true,
    request: { params: listParams },
    responses: { 200: shoppingListDetailsSchema },
  }),
  renameShoppingList: defineRoute({
    method: "patch",
    path: "/api/v1/shopping-list/lists/:listId",
    operationId: "renameShoppingList",
    description: `Renames a list; an archived list is \`list-archived\`. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      params: listParams,
      body: z.strictObject({ name: listNameSchema }).describe("The list's new name."),
    },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  addShoppingItem: defineRoute({
    method: "post",
    path: "/api/v1/shopping-list/lists/:listId/items",
    operationId: "addShoppingItem",
    description: `Adds an item to a list, as added by the caller; the fields left out take their defaults. Items are never merged by name. With an \`id\` the family already has, it adds nothing and answers that item. ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: listParams, body: newItemSchema },
    responses: { 201: shoppingItemSchema.describe("The item added.") },
  }),
  addShoppingItems: defineRoute({
    method: "post",
    path: "/api/v1/shopping-list/lists/:listId/items/batch",
    operationId: "addShoppingItems",
    description: `Quick add: adds several items by name at once, as added by the caller, each with quantity 1 and category \`other\`. Empty names and repeats (trimmed, whatever the case) are dropped. ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      params: listParams,
      body: z
        .strictObject({
          names: z
            .array(
              z.union([
                z.string().describe("A name; an empty one is dropped."),
                z
                  .strictObject({
                    id: newItemIdSchema,
                    name: z.string().describe("A name; an empty one is dropped."),
                  })
                  .describe(
                    "A name with the item's id, made by the caller; an empty name is dropped.",
                  ),
              ]),
            )
            .min(1)
            .max(QUICK_ADD_MAX_NAMES)
            .describe(
              "The names to add, 1–50, each alone or with the item's id made by the caller. A name whose id the family already has adds nothing and answers that item.",
            ),
        })
        .describe("The items to add."),
    },
    responses: {
      200: z
        .strictObject({
          items: z.array(shoppingItemSchema).describe("The items added, in the order given."),
        })
        .describe("The items added."),
    },
  }),
  editShoppingItem: defineRoute({
    method: "patch",
    path: "/api/v1/shopping-list/items/:itemId",
    operationId: "editShoppingItem",
    description: `Changes an item's fields, each on its own: the change received last wins per field. A change that alters nothing sends no live event. ${REPEATED_CHANGE} ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams, headers: idempotencyKeyHeaderSchema, body: itemChangesSchema },
    responses: { 200: shoppingItemSchema.describe("The item as it is now.") },
  }),
  deleteShoppingItem: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/items/:itemId",
    operationId: "deleteShoppingItem",
    description: `Deletes an item for good. Only its owner, a Parent or an admin may; anyone else is \`forbidden\`. ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams },
    responses: { 204: noContent("The item is deleted.") },
  }),
  clearBoughtShoppingItems: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/lists/:listId/bought-items",
    operationId: "clearBoughtShoppingItems",
    description: `Clears bought items from a list for good, other members' items included: those named that are still bought on the list or, with no body, every bought item. Unbought items stay, and so do items ticked off after the caller chose what to clear. ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      params: listParams,
      // Optional, so an app released before the body was added still clears every bought item.
      body: z
        .strictObject({
          itemIds: z
            .array(itemIdSchema)
            .max(CLEAR_BOUGHT_MAX_ITEMS)
            .describe(
              `The bought items the caller chose to clear, at most ${String(CLEAR_BOUGHT_MAX_ITEMS)}; an id not of a bought item on the list is ignored.`,
            ),
        })
        .optional()
        .describe(
          "The items to clear. Left out, as apps released before it leave it, every bought item of the list is cleared.",
        ),
    },
    responses: {
      200: z
        .strictObject({
          clearedCount: z.int().min(0).describe("How many bought items were cleared."),
        })
        .describe("What was cleared."),
    },
  }),
  getShoppingCategoryOrder: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/category-order",
    operationId: "getShoppingCategoryOrder",
    description:
      "Gives the family's category order; a category the stored order lacks comes at the end.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    responses: { 200: shoppingCategoryOrderSchema },
  }),
  changeShoppingCategoryOrder: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/category-order",
    operationId: "changeShoppingCategoryOrder",
    description:
      "Changes the family's category order. Each key at most once; a key left out comes at the end.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { body: shoppingCategoryOrderSchema.describe("The new order.") },
    responses: { 200: shoppingCategoryOrderSchema.describe("The order as it is now.") },
  }),
  tickShoppingItem: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/items/:itemId/bought",
    operationId: "tickShoppingItem",
    description: `Ticks an item as bought by the caller, at the server's time. An item already ticked keeps its first buyer and time. ${REPEATED_CHANGE} ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams, headers: idempotencyKeyHeaderSchema },
    responses: { 200: shoppingItemSchema.describe("The item as it is now.") },
  }),
  untickShoppingItem: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/items/:itemId/bought",
    operationId: "untickShoppingItem",
    description: `Unticks an item, clearing who bought it and when, whoever ticked it; an unticked item stays as it is. ${REPEATED_CHANGE} ${ARCHIVED_LIST_REFUSES} ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams, headers: idempotencyKeyHeaderSchema },
    responses: { 200: shoppingItemSchema.describe("The item as it is now.") },
  }),
  shareShoppingList: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/lists/:listId/shared",
    operationId: "shareShoppingList",
    description: `Shares a private list with the family; only its owner may, anyone else with edit is \`forbidden\`. Sharing can't be undone, and a shared list stays as it is. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: listParams },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  archiveShoppingList: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/lists/:listId/archived",
    operationId: "archiveShoppingList",
    description: `Archives a list, making its items and name read-only; an archived list stays as it is. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: listParams },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  restoreShoppingList: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/lists/:listId/archived",
    operationId: "restoreShoppingList",
    description: `Restores an archived list; a list not archived stays as it is. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: listParams },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  deleteShoppingList: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/lists/:listId",
    operationId: "deleteShoppingList",
    description: `Deletes a list and its items for good, archived or not. Only its owner, a Parent or an admin may; anyone else is \`forbidden\`. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: listParams },
    responses: { 204: noContent("The list is deleted.") },
  }),
  pinShoppingList: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/lists/:listId/pinned",
    operationId: "pinShoppingList",
    description: `Pins a list for the caller alone, so it shows first in their lists; a pinned list stays as it is. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    request: { params: listParams },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  unpinShoppingList: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/lists/:listId/pinned",
    operationId: "unpinShoppingList",
    description: `Unpins a list for the caller; a list not pinned stays as it is. ${PRIVATE_LIST_NOT_FOUND}`,
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    request: { params: listParams },
    responses: { 200: shoppingListSchema.describe("The list as it is now.") },
  }),
  getShoppingSuggestions: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/suggestions",
    operationId: "getShoppingSuggestions",
    description:
      "Gives the family's favourites and history merged by name, ranked by times bought, then last bought, then name; favourites never bought come last. History grows only from ticks on shared lists, and an entry not bought for 12 months is dropped. Not live: read it again to see changes.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          suggestions: z.array(shoppingSuggestionSchema).describe("The suggestions, ranked."),
        })
        .describe("The family's suggestions."),
    },
  }),
  removeShoppingHistoryEntry: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/history/:entryId",
    operationId: "removeShoppingHistoryEntry",
    description:
      "Removes an entry from the family's history; a favourite of the same name stays. An entry of another family is `not-found`.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: z.strictObject({ entryId: historyEntryIdSchema }) },
    responses: { 204: noContent("The entry is removed.") },
  }),
  starShoppingFavourite: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/favourites",
    operationId: "starShoppingFavourite",
    description:
      "Stars a name as one of the family's favourites; a name already starred (trimmed, whatever the case) stays as it is.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      body: z.strictObject({ name: itemNameSchema }).describe("The name to star."),
    },
    responses: { 200: shoppingFavouriteSchema.describe("The favourite as it is now.") },
  }),
  unstarShoppingFavourite: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/favourites/:favouriteId",
    operationId: "unstarShoppingFavourite",
    description:
      "Unstars a favourite; its history entry stays. A favourite of another family is `not-found`.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: z.strictObject({ favouriteId: favouriteIdSchema }) },
    responses: { 204: noContent("The favourite is unstarred.") },
  }),
} as const;
