import { z } from "zod";
import { defineRoute } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const SHOPPING_LIST_MODULE_KEY = "shopping-list";

/** docs/shopping-list/spec.md, Lists and Items: names are trimmed, duplicates allowed. */
export const LIST_NAME_MAX_LENGTH = 80;
export const ITEM_NAME_MAX_LENGTH = 120;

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

export const shoppingListSchema = z
  .strictObject({
    id: listIdSchema,
    name: z.string().describe("The list's name."),
    ownerId: memberIdSchema.describe("The member who made the list."),
    createdAt: z.iso.datetime().describe("When the list was made."),
    openItemCount: z.int().min(0).describe("How many of its items are not bought yet."),
  })
  .describe("A shared list.");

export type ShoppingList = z.infer<typeof shoppingListSchema>;

export const shoppingItemSchema = z
  .strictObject({
    id: itemIdSchema,
    name: z.string().describe("The item's name."),
    addedBy: memberIdSchema.describe("The member who added the item."),
    addedAt: z.iso.datetime().describe("When the item was added."),
    boughtBy: memberIdSchema
      .nullable()
      .describe("The member who ticked the item as bought, or null while it is not bought."),
    boughtAt: z.iso.datetime().nullable().describe("When it was ticked, or null."),
  })
  .describe("An item on a list.");

export type ShoppingItem = z.infer<typeof shoppingItemSchema>;

export const shoppingListDetailsSchema = z
  .strictObject({
    list: shoppingListSchema,
    items: z
      .array(shoppingItemSchema)
      .describe(
        "Items not bought yet first, oldest added first; then bought ones, last bought first.",
      ),
  })
  .describe("A list with its items.");

export type ShoppingListDetails = z.infer<typeof shoppingListDetailsSchema>;

const listParams = z.strictObject({ listId: listIdSchema });
const itemParams = z.strictObject({ itemId: itemIdSchema });

/** Shared lists and their items (docs/shopping-list/spec.md), the core of build plan part 1. */
export const shoppingListRoutes = {
  listShoppingLists: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/lists",
    operationId: "listShoppingLists",
    description: "Lists the family's shopping lists, oldest first, each with its open item count.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          lists: z.array(shoppingListSchema).describe("Every list of the family, oldest first."),
        })
        .describe("The family's shopping lists."),
    },
  }),
  createShoppingList: defineRoute({
    method: "post",
    path: "/api/v1/shopping-list/lists",
    operationId: "createShoppingList",
    description: "Makes a shared list, owned by the caller.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { body: z.strictObject({ name: listNameSchema }).describe("The new list.") },
    responses: { 201: shoppingListSchema.describe("The list made.") },
  }),
  getShoppingList: defineRoute({
    method: "get",
    path: "/api/v1/shopping-list/lists/:listId",
    operationId: "getShoppingList",
    description: "Gives a list with its items; a list of another family is `not-found`.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "view",
    request: { params: listParams },
    responses: { 200: shoppingListDetailsSchema },
  }),
  renameShoppingList: defineRoute({
    method: "patch",
    path: "/api/v1/shopping-list/lists/:listId",
    operationId: "renameShoppingList",
    description: "Renames a list.",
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
    description: "Adds an item to a list by its name, as added by the caller.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: {
      params: listParams,
      body: z.strictObject({ name: itemNameSchema }).describe("The new item."),
    },
    responses: { 201: shoppingItemSchema.describe("The item added.") },
  }),
  tickShoppingItem: defineRoute({
    method: "put",
    path: "/api/v1/shopping-list/items/:itemId/bought",
    operationId: "tickShoppingItem",
    description:
      "Ticks an item as bought by the caller. An item already ticked keeps its first buyer and time.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams },
    responses: { 200: shoppingItemSchema.describe("The item as it is now.") },
  }),
  untickShoppingItem: defineRoute({
    method: "delete",
    path: "/api/v1/shopping-list/items/:itemId/bought",
    operationId: "untickShoppingItem",
    description:
      "Unticks an item, clearing who bought it and when; an unticked item stays as it is.",
    module: SHOPPING_LIST_MODULE_KEY,
    access: "edit",
    request: { params: itemParams },
    responses: { 200: shoppingItemSchema.describe("The item as it is now.") },
  }),
} as const;
