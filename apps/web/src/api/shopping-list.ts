import { shoppingListRoutes } from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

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

/** A list with its items, as the server orders them: not bought first, then bought. */
export function useShoppingList(listId: string) {
  return useQuery({
    queryKey: shoppingListQueryKey(listId),
    queryFn: () => callRoute(shoppingListRoutes.getShoppingList, { params: { listId } }),
  });
}

/** Makes a list. The answer is refetched rather than patched in, so the server's order holds. */
export function useCreateShoppingList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      callRoute(shoppingListRoutes.createShoppingList, { body: { name } }),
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

/** Adds an item to a list; the list's open item count changes with it. */
export function useAddShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      callRoute(shoppingListRoutes.addShoppingItem, { params: { listId }, body: { name } }),
    onSuccess: () => invalidateList(queryClient, listId),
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
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

function invalidateList(queryClient: ReturnType<typeof useQueryClient>, listId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(listId) }),
    queryClient.invalidateQueries({ queryKey: shoppingListsQueryKey }),
  ]);
}
