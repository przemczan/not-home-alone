import type { ShoppingItem } from "@nothomealone/contracts";
import { useState } from "react";
import { useSession } from "../../api/session.ts";

export interface ShoppingMode {
  readonly on: boolean;
  readonly turn: (on: boolean) => void;
  /** Whether the item stands out: added by another member since the mode was turned on, not yet seen. */
  readonly isNew: (item: ShoppingItem) => boolean;
  /** The member ticked or opened the item. */
  readonly see: (itemId: string) => void;
}

/**
 * Shopping mode, display only and kept in memory on this screen. Turning it on takes the items
 * there now as seen; an item another member adds afterwards stands out until the member ticks or
 * opens it, or turns the mode off.
 */
export function useShoppingMode(items: readonly ShoppingItem[]): ShoppingMode {
  const session = useSession();
  const myId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const [seen, setSeen] = useState<ReadonlySet<string> | undefined>(undefined);
  return {
    on: seen !== undefined,
    turn: (on) => {
      setSeen(on ? new Set(items.map((item) => item.id)) : undefined);
    },
    isNew: (item) =>
      seen !== undefined &&
      !seen.has(item.id) &&
      item.boughtBy === null &&
      myId !== undefined &&
      item.addedBy !== myId,
    see: (itemId) => {
      setSeen((current) => (current === undefined ? current : new Set([...current, itemId])));
    },
  };
}
