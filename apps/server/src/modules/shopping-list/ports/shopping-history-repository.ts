import type { Favourite } from "../domain/favourite.ts";
import type { HistoryEntry } from "../domain/history.ts";

/**
 * The family's history and favourites; every call names the family it reads or changes, and an id
 * of another family is never found.
 */
export interface ShoppingHistoryRepository {
  /** The family's entry of the name key, however old. */
  findEntry(familyId: string, nameKey: string): HistoryEntry | undefined;
  /** Saves the entry, adding it or replacing the family's entry of its name key. */
  saveEntry(entry: HistoryEntry): void;
  /** The family's entries last bought at `since` or later, in no particular order. */
  entries(familyId: string, since: Date): HistoryEntry[];
  /** Removes the entry; says whether the family had it. */
  removeEntry(familyId: string, entryId: string): boolean;
  /** Removes the family's entries last bought before `cutoff`, and says how many. */
  removeBoughtBefore(familyId: string, cutoff: Date): number;

  /** The family's favourites, in no particular order. */
  favourites(familyId: string): Favourite[];
  /**
   * Stars the favourite's name; a name key starred already keeps its first favourite, which is
   * given back.
   */
  star(favourite: Favourite): Favourite;
  /** Unstars the favourite; says whether the family had it. */
  unstar(familyId: string, favouriteId: string): boolean;
}
