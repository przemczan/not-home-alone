import { describe, expect, it } from "vitest";
import type { Favourite } from "./favourite.ts";
import type { HistoryEntry } from "./history.ts";
import { rankSuggestions } from "./suggestions.ts";

const at = (day: number): Date => new Date(Date.UTC(2026, 2, day));

function entry(name: string, timesBought: number, day: number): HistoryEntry {
  return {
    id: `entry-${name}`,
    familyId: "family",
    nameKey: name.toLowerCase(),
    name,
    category: "dairy",
    unit: "l",
    lastQuantity: 2,
    timesBought,
    lastBoughtAt: at(day),
    updatedAt: at(day),
  };
}

function favourite(name: string): Favourite {
  return {
    id: `favourite-${name}`,
    familyId: "family",
    nameKey: name.toLowerCase(),
    name,
    starredAt: at(1),
  };
}

describe("ranking suggestions", () => {
  it("ranks by times bought, then last bought, then name; favourites never bought last", () => {
    const ranked = rankSuggestions(
      [entry("Eggs", 2, 1), entry("Milk", 5, 1), entry("Bread", 2, 3), entry("Apples", 2, 1)],
      [favourite("Tea"), favourite("Coffee"), favourite("MILK")],
    );
    expect(ranked.map((suggestion) => suggestion.name)).toEqual([
      "Milk",
      "Bread",
      "Apples",
      "Eggs",
      "Coffee",
      "Tea",
    ]);
  });

  it("merges an entry and a favourite of one name, keeping the entry's name and fields", () => {
    const [merged, starredOnly] = rankSuggestions(
      [entry("Milk", 1, 2)],
      [favourite("milk"), favourite("Tea")],
    );
    expect(merged).toEqual({
      historyId: "entry-Milk",
      favouriteId: "favourite-milk",
      name: "Milk",
      category: "dairy",
      unit: "l",
      lastQuantity: 2,
      timesBought: 1,
      lastBoughtAt: at(2),
      favourite: true,
    });
    expect(starredOnly).toEqual({
      historyId: null,
      favouriteId: "favourite-Tea",
      name: "Tea",
      category: "other",
      unit: null,
      lastQuantity: null,
      timesBought: 0,
      lastBoughtAt: null,
      favourite: true,
    });
  });

  it("is empty with no history and no favourites", () => {
    expect(rankSuggestions([], [])).toEqual([]);
  });
});
