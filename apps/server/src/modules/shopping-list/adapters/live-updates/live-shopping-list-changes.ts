import {
  itemAddedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listCreatedEvent,
  listRenamedEvent,
  type ShoppingListLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { ShoppingListChanges } from "../../ports/shopping-list-changes.ts";

/**
 * Every list is shared for now, so every change reaches everyone with view on the module; private
 * lists will name their members as the audience.
 */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/** Sends the module's changes to open screens as its live events. */
export class LiveShoppingListChanges implements ShoppingListChanges {
  readonly #events: LiveEvents<ShoppingListLiveEvent>;

  constructor(events: LiveEvents<ShoppingListLiveEvent>) {
    this.#events = events;
  }

  listCreated(listId: string): void {
    this.#events.publish({ type: listCreatedEvent.type, listId }, everyoneWithView);
  }

  listRenamed(listId: string): void {
    this.#events.publish({ type: listRenamedEvent.type, listId }, everyoneWithView);
  }

  itemAdded(listId: string, itemId: string): void {
    this.#events.publish({ type: itemAddedEvent.type, listId, itemId }, everyoneWithView);
  }

  itemTicked(listId: string, itemId: string): void {
    this.#events.publish({ type: itemTickedEvent.type, listId, itemId }, everyoneWithView);
  }

  itemUnticked(listId: string, itemId: string): void {
    this.#events.publish({ type: itemUntickedEvent.type, listId, itemId }, everyoneWithView);
  }
}
