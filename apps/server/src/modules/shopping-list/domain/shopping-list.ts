import { normalizeListName } from "./names.ts";

/** A shared list of the family; private lists and archiving come in a later part. */
export interface ShoppingList {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  /** The member who made the list. */
  readonly ownerId: string;
  readonly createdAt: Date;
  /** When the list's own fields last changed; adding or ticking its items leaves it. */
  readonly updatedAt: Date;
}

/** A list with how many of its items are not bought yet, as the lists screen shows it. */
export interface ShoppingListSummary {
  readonly list: ShoppingList;
  readonly openItemCount: number;
}

/** A new list, owned by the member who made it, its name checked against the name rules. */
export function newList(details: {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly ownerId: string;
  readonly at: Date;
}): ShoppingList {
  return {
    id: details.id,
    familyId: details.familyId,
    name: normalizeListName(details.name),
    ownerId: details.ownerId,
    createdAt: details.at,
    updatedAt: details.at,
  };
}

/** The list under a new name; renaming to the same name still counts as a change. */
export function renamed(list: ShoppingList, name: string, at: Date): ShoppingList {
  return { ...list, name: normalizeListName(name), updatedAt: at };
}
