import {
  boughtItemsClearedEvent,
  categoryOrderChangedEvent,
  itemAddedEvent,
  itemChangedEvent,
  itemDeletedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listCreatedEvent,
  listRenamedEvent,
  type ShoppingListLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { ShoppingListChanges } from "../../ports/shopping-list-changes.ts";

/** Everyone with view on the module. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * Who hears of a change to the list. Every list is shared for now, so everyone with view; private
 * lists will name their members here, the one place to change.
 */
function audienceOf(_listId: string): PublishOptions {
  return everyoneWithView;
}

/** Sends the module's changes to open screens as its live events. */
export class LiveShoppingListChanges implements ShoppingListChanges {
  readonly #events: LiveEvents<ShoppingListLiveEvent>;

  constructor(events: LiveEvents<ShoppingListLiveEvent>) {
    this.#events = events;
  }

  listCreated(listId: string): void {
    this.#events.publish({ type: listCreatedEvent.type, listId }, audienceOf(listId));
  }

  listRenamed(listId: string): void {
    this.#events.publish({ type: listRenamedEvent.type, listId }, audienceOf(listId));
  }

  itemAdded(listId: string, itemId: string): void {
    this.#events.publish({ type: itemAddedEvent.type, listId, itemId }, audienceOf(listId));
  }

  itemTicked(listId: string, itemId: string): void {
    this.#events.publish({ type: itemTickedEvent.type, listId, itemId }, audienceOf(listId));
  }

  itemUnticked(listId: string, itemId: string): void {
    this.#events.publish({ type: itemUntickedEvent.type, listId, itemId }, audienceOf(listId));
  }

  itemChanged(listId: string, itemId: string): void {
    this.#events.publish({ type: itemChangedEvent.type, listId, itemId }, audienceOf(listId));
  }

  itemDeleted(listId: string, itemId: string): void {
    this.#events.publish({ type: itemDeletedEvent.type, listId, itemId }, audienceOf(listId));
  }

  boughtItemsCleared(listId: string): void {
    this.#events.publish({ type: boughtItemsClearedEvent.type, listId }, audienceOf(listId));
  }

  /** The order is the family's, so it reaches everyone with view whatever lists they see. */
  categoryOrderChanged(): void {
    this.#events.publish({ type: categoryOrderChangedEvent.type }, everyoneWithView);
  }
}
