import type { ShoppingList } from "@nothomealone/contracts";
import { useState } from "react";
import { useSession } from "../../../api/session.ts";
import { useShoppingLists } from "../../../api/shopping-list.ts";
import type { ShoppingItemDraft } from "./drafts.ts";

/** The `localStorage` key of the list a member last added to this way, on this device. */
const lastListKey = (memberId: string) => `nha-just-say-it-list-${memberId}`;

function storedLastList(memberId: string): string | null {
  try {
    return window.localStorage.getItem(lastListKey(memberId));
  } catch {
    // Storage may be blocked; the lists then come in their own order.
    return null;
  }
}

export interface ListsToAddTo {
  /** The lists that take an item, the one to offer first at the front; undefined until loaded. */
  readonly lists: readonly ShoppingList[] | undefined;
  readonly failed: boolean;
  readonly reload: () => void;
  readonly remember: (listId: string) => void;
}

/**
 * The lists the member may add an item to: the one they last used here first, then those they
 * pinned, then the rest, oldest first. Nothing is loaded unless there is an item to add.
 */
export function useListsToAddTo(enabled: boolean): ListsToAddTo {
  const session = useSession();
  const memberId = session.data?.signedIn === true ? session.data.member.id : "";
  const query = useShoppingLists({ enabled });
  // Read once, so an item left on screen keeps its list when another was added elsewhere.
  const [lastListId] = useState(() => storedLastList(memberId));
  const rank = (list: ShoppingList) => (list.id === lastListId ? 0 : list.pinned ? 1 : 2);
  return {
    lists: query.data?.lists
      .filter((list) => list.archivedAt === null)
      .toSorted((a, b) => rank(a) - rank(b)),
    failed: query.isError && query.data === undefined,
    reload: () => {
      void query.refetch();
    },
    remember: (listId) => {
      try {
        window.localStorage.setItem(lastListKey(memberId), listId);
      } catch {
        // Not remembered; the item was still added.
      }
    },
  };
}

/** The list an item goes on; undefined while it has none it can go on. */
export function listFor(
  draft: ShoppingItemDraft,
  lists: readonly ShoppingList[] | undefined,
): ShoppingList | undefined {
  return draft.listId === undefined ? lists?.[0] : lists?.find(({ id }) => id === draft.listId);
}
