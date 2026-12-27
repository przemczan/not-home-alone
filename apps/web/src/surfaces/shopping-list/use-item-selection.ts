import { useState } from "react";
import type { ShownItem } from "../../api/offline/overlay.ts";
import { useMayDeleteOf } from "./use-may-delete.ts";

export interface ItemSelection {
  /** Whether the member is selecting: each item's checkbox picks it instead of ticking it off. */
  readonly active: boolean;
  /** Whether there is an item to select: one the member may delete. */
  readonly available: boolean;
  readonly start: () => void;
  readonly end: () => void;
  readonly mayPick: (item: ShownItem) => boolean;
  readonly isPicked: (item: ShownItem) => boolean;
  readonly toggle: (item: ShownItem) => void;
  /** The picked items still on the list, in its order. */
  readonly pickedIds: readonly string[];
  /** Whether every item the member may delete is picked. */
  readonly allPicked: boolean;
  /** Picks every item the member may delete, or none when all are picked. */
  readonly toggleAll: () => void;
}

/**
 * Selecting a list's items to delete, kept in memory on this screen. Only items the member may
 * delete can be picked; one deleted meanwhile, by another member too, leaves the selection, and
 * with none left to pick selecting ends.
 */
export function useItemSelection(items: readonly ShownItem[], canChange: boolean): ItemSelection {
  const mayDelete = useMayDeleteOf();
  /** The picked ids while selecting; undefined while not. */
  const [picked, setPicked] = useState<ReadonlySet<string> | undefined>(undefined);
  const mayPick = (item: ShownItem) => canChange && mayDelete(item.addedBy);
  const pickableIds = items.filter(mayPick).map((item) => item.id);
  const pickedIds = pickableIds.filter((id) => picked?.has(id) === true);
  const available = pickableIds.length > 0;
  const allPicked = available && pickedIds.length === pickableIds.length;

  // Ended for good, so an item added later doesn't start selecting again by itself.
  if (picked !== undefined && !available) setPicked(undefined);

  return {
    active: picked !== undefined && available,
    available,
    start: () => {
      setPicked(new Set());
    },
    end: () => {
      setPicked(undefined);
    },
    mayPick,
    isPicked: (item) => pickedIds.includes(item.id),
    toggle: (item) => {
      setPicked((current) => {
        const next = new Set(current);
        if (!next.delete(item.id)) next.add(item.id);
        return next;
      });
    },
    pickedIds,
    allPicked,
    toggleAll: () => {
      setPicked(new Set(allPicked ? [] : pickableIds));
    },
  };
}
