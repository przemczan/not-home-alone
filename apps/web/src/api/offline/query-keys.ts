import { SHOPPING_LIST_MODULE_KEY } from "@nothomealone/contracts";

/**
 * The shopping list's query keys the offline layer reads and writes, the same as shopping-list.ts
 * names them (query-keys.test.ts checks). They are repeated here because shopping-list.ts uses the
 * offline layer, which must not import it back.
 */

/** Every query of the shopping list, which the sender refetches once the outbox is sent. */
export const shoppingListModuleKey = [SHOPPING_LIST_MODULE_KEY] as const;

export const listsKey = [SHOPPING_LIST_MODULE_KEY, "lists"] as const;

/** Every list's own query, whatever its id. */
export const listQueriesKey = [SHOPPING_LIST_MODULE_KEY, "list"] as const;

export function listKey(listId: string) {
  return [...listQueriesKey, listId] as const;
}

export const categoryOrderKey = [SHOPPING_LIST_MODULE_KEY, "category-order"] as const;

export const suggestionsKey = [SHOPPING_LIST_MODULE_KEY, "suggestions"] as const;
