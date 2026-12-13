import { historyKey, normalizeItemName } from "./names.ts";

/** A name the family starred by hand; one set for the whole family, apart from the history. */
export interface Favourite {
  readonly id: string;
  readonly familyId: string;
  /** The name it matches by: {@link historyKey}. */
  readonly nameKey: string;
  /** The name as first starred. */
  readonly name: string;
  readonly starredAt: Date;
}

/** A new favourite of the name, checked against the item name rules; throws `InvalidName`. */
export function newFavourite(details: {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly at: Date;
}): Favourite {
  const name = normalizeItemName(details.name);
  return {
    id: details.id,
    familyId: details.familyId,
    nameKey: historyKey(name),
    name,
    starredAt: details.at,
  };
}
