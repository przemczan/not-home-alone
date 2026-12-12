/** A shopping list rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class ShoppingListError extends Error {}

/** A list or item name breaks the name rules (docs/shopping-list/spec.md, Lists and Items). */
export class InvalidName extends ShoppingListError {
  override readonly name = "InvalidName";
}

/**
 * No list with the id in the caller's family. A list of another family is not found either, so no
 * answer tells which ids exist elsewhere.
 */
export class ShoppingListNotFound extends ShoppingListError {
  override readonly name = "ShoppingListNotFound";
  constructor() {
    super("There is no such list.");
  }
}

/** No item with the id in the caller's family, as {@link ShoppingListNotFound} is for lists. */
export class ShoppingItemNotFound extends ShoppingListError {
  override readonly name = "ShoppingItemNotFound";
  constructor() {
    super("There is no such item.");
  }
}
