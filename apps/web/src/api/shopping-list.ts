import {
  problemTypes,
  shoppingListRoutes,
  type CategoryKey,
  type ShoppingCategoryOrder,
  type ShoppingItemChanges,
  type UnitKey,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiProblem, callRoute } from "./client.ts";

/**
 * Every query of the shopping list starts with the module's key, so the live-updates provider
 * refetches them all when the module is switched or the member's permission on it changes.
 */
export const shoppingListsQueryKey = ["shopping-list", "lists"] as const;

/** One list with its items. */
export function shoppingListQueryKey(listId: string) {
  return ["shopping-list", "list", listId] as const;
}

/** The family's lists, oldest first, each with how many of its items are still to buy. */
export function useShoppingLists() {
  return useQuery({
    queryKey: shoppingListsQueryKey,
    queryFn: () => callRoute(shoppingListRoutes.listShoppingLists),
  });
}

/** How many times a failed load of a list is tried again; the query client's own default. */
const LIST_LOAD_RETRIES = 3;

/** A list with its items, as the server orders them: not bought first, then bought. */
export function useShoppingList(listId: string) {
  return useQuery({
    queryKey: shoppingListQueryKey(listId),
    queryFn: () => callRoute(shoppingListRoutes.getShoppingList, { params: { listId } }),
    // A list not found was deleted, or is another member's private list: trying again can't find
    // it, and its screen goes back to the lists at once.
    retry: (failureCount, error) =>
      !(error instanceof ApiProblem && error.problem.type === problemTypes.notFound) &&
      failureCount < LIST_LOAD_RETRIES,
  });
}

/** A new list: its name, and whether only its maker sees it. */
export interface NewShoppingList {
  readonly name: string;
  readonly private: boolean;
}

/** Makes a list. The answer is refetched rather than patched in, so the server's order holds. */
export function useCreateShoppingList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (list: NewShoppingList) =>
      callRoute(shoppingListRoutes.createShoppingList, { body: list }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingListsQueryKey }),
  });
}

/** Renames a list; its name shows on the lists screen too. */
export function useRenameShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      callRoute(shoppingListRoutes.renameShoppingList, { params: { listId }, body: { name } }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Shares the owner's private list with the family, for good. */
export function useShareShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(shoppingListRoutes.shareShoppingList, { params: { listId } }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Archives a list, which makes its items and name read-only, or restores it. */
export function useArchiveShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) =>
      callRoute(
        archived ? shoppingListRoutes.archiveShoppingList : shoppingListRoutes.restoreShoppingList,
        { params: { listId } },
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/**
 * Deletes a list and its items for good: its owner, a Parent or an admin may. Its own query then
 * answers not-found, which sends its screen back to the lists, as another member's delete does.
 */
export function useDeleteShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(shoppingListRoutes.deleteShoppingList, { params: { listId } }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Pins a list for this member alone, so it shows first on their lists screen, or unpins it. */
export function usePinShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinned: boolean) =>
      callRoute(
        pinned ? shoppingListRoutes.pinShoppingList : shoppingListRoutes.unpinShoppingList,
        { params: { listId } },
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** A new item: its name, and the fields that take their defaults when left out. */
export interface NewShoppingItem {
  readonly name: string;
  readonly quantity?: number;
  readonly unit?: UnitKey | null;
  readonly category?: CategoryKey;
  readonly note?: string | null;
}

/** Adds an item to a list; the list's open item count changes with it. */
export function useAddShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: NewShoppingItem) =>
      callRoute(shoppingListRoutes.addShoppingItem, { params: { listId }, body: item }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Quick add: several items by name in one call, each with the defaults. */
export function useAddShoppingItems(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (names: readonly string[]) =>
      callRoute(shoppingListRoutes.addShoppingItems, {
        params: { listId },
        body: { names: [...names] },
      }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

export interface ItemEdit {
  readonly itemId: string;
  /** Only the fields that changed; a null unit or note clears it. */
  readonly changes: ShoppingItemChanges;
}

/** Changes an item's fields, each on its own. */
export function useEditShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, changes }: ItemEdit) =>
      callRoute(shoppingListRoutes.editShoppingItem, { params: { itemId }, body: changes }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Deletes an item for good: its owner, a Parent or an admin may. */
export function useDeleteShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      callRoute(shoppingListRoutes.deleteShoppingItem, { params: { itemId } }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Clears every bought item from a list; answers how many went. */
export function useClearBoughtItems(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      callRoute(shoppingListRoutes.clearBoughtShoppingItems, { params: { listId } }),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** The family's category order, which every list groups its unbought items by. */
export const shoppingCategoryOrderQueryKey = ["shopping-list", "category-order"] as const;

/** Every list's query, whatever its id: their items are sorted by the category order. */
export const shoppingListQueriesKey = ["shopping-list", "list"] as const;

export function useShoppingCategoryOrder() {
  return useQuery({
    queryKey: shoppingCategoryOrderQueryKey,
    queryFn: () => callRoute(shoppingListRoutes.getShoppingCategoryOrder),
  });
}

/** Changes the family's category order; every list regroups by it. */
export function useChangeShoppingCategoryOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (categories: readonly CategoryKey[]) =>
      callRoute(shoppingListRoutes.changeShoppingCategoryOrder, {
        body: { categories: [...categories] },
      }),
    onSuccess: (order) => {
      queryClient.setQueryData<ShoppingCategoryOrder>(shoppingCategoryOrderQueryKey, order);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: shoppingCategoryOrderQueryKey }),
        queryClient.invalidateQueries({ queryKey: shoppingListQueriesKey }),
      ]);
    },
  });
}

export interface ItemTick {
  readonly itemId: string;
  /** True to tick the item as bought, false to untick it. */
  readonly bought: boolean;
}

/** Ticks or unticks an item of a list; it moves in the list, and the open item count changes. */
export function useTickShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, bought }: ItemTick) =>
      callRoute(
        bought ? shoppingListRoutes.tickShoppingItem : shoppingListRoutes.untickShoppingItem,
        { params: { itemId } },
      ),
    // A tick on a shared list adds to the history, which the suggestions don't hear of live.
    onSuccess: () =>
      Promise.all([
        invalidateList(queryClient, listId),
        queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
      ]),
  });
}

/**
 * The family's favourites and history merged by name, ranked by the server. Not live: read again
 * each time a screen showing them mounts, and after this member's own changes to them.
 */
export const shoppingSuggestionsQueryKey = ["shopping-list", "suggestions"] as const;

export function useShoppingSuggestions() {
  return useQuery({
    queryKey: shoppingSuggestionsQueryKey,
    queryFn: () => callRoute(shoppingListRoutes.getShoppingSuggestions),
  });
}

/** Stars a name as one of the family's favourites; a name already starred stays as it is. */
export function useStarFavourite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      callRoute(shoppingListRoutes.starShoppingFavourite, { body: { name } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

/** Unstars a favourite; its history entry stays. */
export function useUnstarFavourite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (favouriteId: string) =>
      callRoute(shoppingListRoutes.unstarShoppingFavourite, { params: { favouriteId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

/** Removes an entry from the family's history; a favourite of the same name stays. */
export function useRemoveHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) =>
      callRoute(shoppingListRoutes.removeShoppingHistoryEntry, { params: { entryId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

function invalidateList(queryClient: ReturnType<typeof useQueryClient>, listId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(listId) }),
    queryClient.invalidateQueries({ queryKey: shoppingListsQueryKey }),
  ]);
}
