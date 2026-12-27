import {
  CLEAR_BOUGHT_MAX_ITEMS,
  problemTypes,
  QUICK_ADD_MAX_NAMES,
  shoppingListRoutes,
  type CategoryKey,
  type ShoppingCategoryOrder,
  type ShoppingItemChanges,
  type ShoppingListDetails,
  type UnitKey,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiProblem, callRoute } from "./client.ts";
import { newChangeId } from "./offline/client-id.ts";
import { whenOutboxEmpty } from "./offline/online-only.ts";
import { addToOutbox, useOutboxEntries, type NewOutboxEntry } from "./offline/outbox.ts";
import { shownList } from "./offline/overlay.ts";
import { useSession } from "./session.ts";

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
export function useShoppingLists({ enabled = true }: { readonly enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: shoppingListsQueryKey,
    queryFn: () => callRoute(shoppingListRoutes.listShoppingLists),
  });
}

/** How many times a failed load of a list is tried again; the query client's own default. */
const LIST_LOAD_RETRIES = 3;

/**
 * A list with its items, as the server orders them: not bought first, then bought; with the
 * member's changes still in the outbox shown on top, each such item marked `waiting`.
 */
export function useShoppingList(listId: string) {
  const pending = useOutboxEntries();
  // Kept while the outbox stays the same, so the shown list is worked out again only on a change.
  const select = useCallback(
    (details: ShoppingListDetails) => shownList(details, pending),
    [pending],
  );
  return useQuery({
    queryKey: shoppingListQueryKey(listId),
    queryFn: () => callRoute(shoppingListRoutes.getShoppingList, { params: { listId } }),
    select,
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
      whenOutboxEmpty(() => callRoute(shoppingListRoutes.createShoppingList, { body: list })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingListsQueryKey }),
  });
}

/** Renames a list; its name shows on the lists screen too. */
export function useRenameShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.renameShoppingList, { params: { listId }, body: { name } }),
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Shares the owner's private list with the family, for good. */
export function useShareShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.shareShoppingList, { params: { listId } }),
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Archives a list, which makes its items and name read-only, or restores it. */
export function useArchiveShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) =>
      whenOutboxEmpty(() =>
        callRoute(
          archived
            ? shoppingListRoutes.archiveShoppingList
            : shoppingListRoutes.restoreShoppingList,
          { params: { listId } },
        ),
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
    mutationFn: () =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.deleteShoppingList, { params: { listId } }),
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/** Pins a list for this member alone, so it shows first on their lists screen, or unpins it. */
export function usePinShoppingList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pinned: boolean) =>
      whenOutboxEmpty(() =>
        callRoute(
          pinned ? shoppingListRoutes.pinShoppingList : shoppingListRoutes.unpinShoppingList,
          { params: { listId } },
        ),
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

/**
 * The signed-in member's id, whose outbox a change goes in; undefined while signed out, when no
 * screen that changes the list shows.
 */
function useMemberId(): string | undefined {
  const session = useSession();
  return session.data?.signedIn === true ? session.data.member.id : undefined;
}

/** What every outbox entry of one item change holds, besides its kind and fields. */
function entryBase(
  memberId: string,
  listId: string,
  itemName: string,
  itemId: string | undefined,
): Omit<NewOutboxEntry, "kind" | "fields"> {
  const changeId = newChangeId();
  return {
    changeId,
    createdAt: new Date().toISOString(),
    listId,
    // A new item's id is its add's own id (outbox.ts).
    itemId: itemId ?? changeId,
    itemName,
    memberId,
  };
}

/**
 * A change the outbox takes (docs/live-updates/spec.md › Offline shopping list): it shows at once
 * through `useShoppingList`, online or not, and the outbox sender sends it, after which it refetches
 * every query of the module, the suggestions too. So it settles once stored, and never pauses
 * offline as a mutation needing the network would.
 */
function useOutboxMutation<Input>(entriesOf: (input: Input, memberId: string) => NewOutboxEntry[]) {
  const memberId = useMemberId();
  return useMutation({
    networkMode: "always",
    mutationFn: async (input: Input) => {
      if (memberId === undefined) throw new Error("Only a signed-in member changes a list.");
      // One after another, so the outbox keeps the order they were given in.
      for (const entry of entriesOf(input, memberId)) await addToOutbox(entry);
    },
  });
}

/** Adds an item to a list; the list's open item count changes with it. */
export function useAddShoppingItem(listId: string) {
  return useOutboxMutation((item: NewShoppingItem, memberId) => [
    { ...entryBase(memberId, listId, item.name, undefined), kind: "add", fields: item },
  ]);
}

/** An item to add now, with the id that makes trying it again safe. */
export interface ShoppingItemToAdd extends NewShoppingItem {
  readonly id: string;
  readonly listId: string;
}

/**
 * Adds an item without the outbox, so a refusal, such as a list archived meanwhile, reaches the
 * caller. It needs the server, and never makes a second item of an id it already added.
 */
export function useAddShoppingItemOnline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ listId, ...item }: ShoppingItemToAdd) =>
      callRoute(shoppingListRoutes.addShoppingItem, { params: { listId }, body: item }),
    // After a refusal too: the list may be archived or gone.
    onSettled: (_item, _error, { listId }) => invalidateList(queryClient, listId),
  });
}

/** The key two names of a quick add match by: trimmed, in Unicode NFC and lower case. */
function nameKey(name: string): string {
  return name.trim().normalize("NFC").toLowerCase();
}

/**
 * The names a quick add adds, as the server would take them: each trimmed, in the order given,
 * the empty ones dropped and a name given again, whatever the case, dropped after its first.
 */
export function quickAddNames(lines: readonly string[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const line of lines) {
    const name = line.trim();
    const key = nameKey(name);
    if (name === "" || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/**
 * Quick add: several items by name, each with the defaults, at most `QUICK_ADD_MAX_NAMES` at once.
 * Each goes in the outbox as its own add, so each is sent, and dropped, on its own.
 */
export function useAddShoppingItems(listId: string) {
  return useOutboxMutation((lines: readonly string[], memberId) => {
    const names = quickAddNames(lines);
    if (names.length === 0 || names.length > QUICK_ADD_MAX_NAMES) {
      throw new RangeError(`A quick add takes 1–${String(QUICK_ADD_MAX_NAMES)} names.`);
    }
    return names.map((name): NewOutboxEntry => ({
      ...entryBase(memberId, listId, name, undefined),
      kind: "add",
      fields: { name },
    }));
  });
}

export interface ItemEdit {
  readonly itemId: string;
  /** The item's name, for the notice should the change be dropped. */
  readonly itemName: string;
  /** Only the fields that changed; a null unit or note clears it. */
  readonly changes: ShoppingItemChanges;
}

/** Changes an item's fields, each on its own. */
export function useEditShoppingItem(listId: string) {
  return useOutboxMutation(({ itemId, itemName, changes }: ItemEdit, memberId) => [
    {
      ...entryBase(memberId, listId, changes.name ?? itemName, itemId),
      kind: "edit",
      fields: changes,
    },
  ]);
}

/** Deletes an item for good: its owner, a Parent or an admin may. */
export function useDeleteShoppingItem(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.deleteShoppingItem, { params: { itemId } }),
      ),
    onSuccess: () => invalidateList(queryClient, listId),
  });
}

/**
 * Deletes several items for good, one after another. One already gone, deleted by another member
 * meanwhile, counts as deleted. A failure stops there, and the list is read again either way, as
 * some may have gone before it.
 */
export function useDeleteShoppingItems(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemIds: readonly string[]) =>
      whenOutboxEmpty(async () => {
        for (const itemId of itemIds) {
          try {
            await callRoute(shoppingListRoutes.deleteShoppingItem, { params: { itemId } });
          } catch (error) {
            const alreadyGone =
              error instanceof ApiProblem && error.problem.type === problemTypes.notFound;
            if (!alreadyGone) throw error;
          }
        }
      }),
    onSettled: () => invalidateList(queryClient, listId),
  });
}

/**
 * Clears the bought items the member chose from a list, by their ids, and answers how many went:
 * an item ticked off since, by another member too, stays. More than `CLEAR_BOUGHT_MAX_ITEMS` go
 * in several clears.
 */
export function useClearBoughtItems(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemIds: readonly string[]) =>
      whenOutboxEmpty(async () => {
        let clearedCount = 0;
        for (let start = 0; start < itemIds.length; start += CLEAR_BOUGHT_MAX_ITEMS) {
          const cleared = await callRoute(shoppingListRoutes.clearBoughtShoppingItems, {
            params: { listId },
            body: { itemIds: itemIds.slice(start, start + CLEAR_BOUGHT_MAX_ITEMS) },
          });
          clearedCount += cleared.clearedCount;
        }
        return { clearedCount };
      }),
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
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.changeShoppingCategoryOrder, {
          body: { categories: [...categories] },
        }),
      ),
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
  /** The item's name, for the notice should the change be dropped. */
  readonly itemName: string;
  /** True to tick the item as bought, false to untick it. */
  readonly bought: boolean;
}

/**
 * Ticks or unticks an item of a list; it moves in the list, and the open item count changes. A
 * tick on a shared list adds to the history, which the suggestions read again once it is sent.
 */
export function useTickShoppingItem(listId: string) {
  return useOutboxMutation(({ itemId, itemName, bought }: ItemTick, memberId) => [
    { ...entryBase(memberId, listId, itemName, itemId), kind: bought ? "tick" : "untick" },
  ]);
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
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.starShoppingFavourite, { body: { name } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

/** Unstars a favourite; its history entry stays. */
export function useUnstarFavourite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (favouriteId: string) =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.unstarShoppingFavourite, { params: { favouriteId } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

/** Removes an entry from the family's history; a favourite of the same name stays. */
export function useRemoveHistoryEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) =>
      whenOutboxEmpty(() =>
        callRoute(shoppingListRoutes.removeShoppingHistoryEntry, { params: { entryId } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: shoppingSuggestionsQueryKey }),
  });
}

function invalidateList(queryClient: ReturnType<typeof useQueryClient>, listId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: shoppingListQueryKey(listId) }),
    queryClient.invalidateQueries({ queryKey: shoppingListsQueryKey }),
  ]);
}
