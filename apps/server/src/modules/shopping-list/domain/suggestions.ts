import type { Favourite } from "./favourite.ts";
import type { HistoryEntry } from "./history.ts";
import { DEFAULT_CATEGORY, type CategoryKey, type UnitKey } from "./item-fields.ts";

/** A name to suggest while adding an item: a history entry, a favourite, or both. */
export interface Suggestion {
  readonly historyId: string | null;
  readonly favouriteId: string | null;
  readonly name: string;
  readonly category: CategoryKey;
  readonly unit: UnitKey | null;
  readonly lastQuantity: number | null;
  /** 0 for a favourite never bought on a shared list. */
  readonly timesBought: number;
  readonly lastBoughtAt: Date | null;
  readonly favourite: boolean;
}

/**
 * The family's history and favourites merged by name key, ranked by the history alone: times
 * bought, then last bought, most first; then by name key. A favourite never bought comes after
 * every bought name. Starring never moves a name up.
 */
export function rankSuggestions(
  history: readonly HistoryEntry[],
  favourites: readonly Favourite[],
): Suggestion[] {
  const starred = new Map(favourites.map((favourite) => [favourite.nameKey, favourite]));
  const bought = history.map((entry) => {
    const favourite = starred.get(entry.nameKey);
    starred.delete(entry.nameKey);
    return { key: entry.nameKey, suggestion: fromEntry(entry, favourite) };
  });
  const neverBought = [...starred.values()].map((favourite) => ({
    key: favourite.nameKey,
    suggestion: fromFavourite(favourite),
  }));
  return [
    ...bought.toSorted(
      (a, b) =>
        b.suggestion.timesBought - a.suggestion.timesBought ||
        (b.suggestion.lastBoughtAt?.getTime() ?? 0) - (a.suggestion.lastBoughtAt?.getTime() ?? 0) ||
        byKey(a.key, b.key),
    ),
    ...neverBought.toSorted((a, b) => byKey(a.key, b.key)),
  ].map(({ suggestion }) => suggestion);
}

function fromEntry(entry: HistoryEntry, favourite: Favourite | undefined): Suggestion {
  return {
    historyId: entry.id,
    favouriteId: favourite?.id ?? null,
    name: entry.name,
    category: entry.category,
    unit: entry.unit,
    lastQuantity: entry.lastQuantity,
    timesBought: entry.timesBought,
    lastBoughtAt: entry.lastBoughtAt,
    favourite: favourite !== undefined,
  };
}

function fromFavourite(favourite: Favourite): Suggestion {
  return {
    historyId: null,
    favouriteId: favourite.id,
    name: favourite.name,
    category: DEFAULT_CATEGORY,
    unit: null,
    lastQuantity: null,
    timesBought: 0,
    lastBoughtAt: null,
    favourite: true,
  };
}

function byKey(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
