import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { itemIdSchema, listIdSchema } from "./routes.ts";

/** A list was made. */
export const listCreatedEvent = defineLiveEvent("shopping-list.list-created", {
  listId: listIdSchema,
});

/** A list was renamed. */
export const listRenamedEvent = defineLiveEvent("shopping-list.list-renamed", {
  listId: listIdSchema,
});

/** An item was added to a list. */
export const itemAddedEvent = defineLiveEvent("shopping-list.item-added", {
  listId: listIdSchema,
  itemId: itemIdSchema,
});

/** An item was ticked as bought; a repeat tick sends none. */
export const itemTickedEvent = defineLiveEvent("shopping-list.item-ticked", {
  listId: listIdSchema,
  itemId: itemIdSchema,
});

/** An item was unticked; unticking an unticked item sends none. */
export const itemUntickedEvent = defineLiveEvent("shopping-list.item-unticked", {
  listId: listIdSchema,
  itemId: itemIdSchema,
});

/** An item's fields were changed; a change that alters nothing sends none. */
export const itemChangedEvent = defineLiveEvent("shopping-list.item-changed", {
  listId: listIdSchema,
  itemId: itemIdSchema,
});

/** An item was deleted for good. */
export const itemDeletedEvent = defineLiveEvent("shopping-list.item-deleted", {
  listId: listIdSchema,
  itemId: itemIdSchema,
});

/** A list's bought items were cleared for good; clearing none sends none. */
export const boughtItemsClearedEvent = defineLiveEvent("shopping-list.bought-items-cleared", {
  listId: listIdSchema,
});

/** The family's category order was changed. */
export const categoryOrderChangedEvent = defineLiveEvent(
  "shopping-list.category-order-changed",
  {},
);

/** Every live event of the shopping list; they carry ids only. */
export const shoppingListEvents = [
  listCreatedEvent,
  listRenamedEvent,
  itemAddedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  itemChangedEvent,
  itemDeletedEvent,
  boughtItemsClearedEvent,
  categoryOrderChangedEvent,
] as const;

export type ShoppingListLiveEvent = LiveEventPayload<(typeof shoppingListEvents)[number]>;
