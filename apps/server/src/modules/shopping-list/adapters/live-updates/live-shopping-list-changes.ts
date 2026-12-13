import {
  boughtItemsClearedEvent,
  categoryOrderChangedEvent,
  itemAddedEvent,
  itemChangedEvent,
  itemDeletedEvent,
  itemTickedEvent,
  itemUntickedEvent,
  listArchivedEvent,
  listCreatedEvent,
  listDeletedEvent,
  listRenamedEvent,
  listRestoredEvent,
  listShownEvent,
  type ShoppingListLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { ChangedList, ShoppingListChanges } from "../../ports/shopping-list-changes.ts";

/** Everyone with view on the module. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * Who hears of a change to the list or its items, the one place that decides it: its owner alone
 * for a private list, everyone with view for a shared one
 * (docs/live-updates/decisions/0004-shopping-list-sharing-events.md).
 */
function audienceOf(list: ChangedList): PublishOptions {
  if (list.visibility === "private") {
    return { audience: { kind: "members", memberIds: [list.ownerId] } };
  }
  return everyoneWithView;
}

/** Sends the module's changes to open screens as their live events. */
export class LiveShoppingListChanges implements ShoppingListChanges {
  readonly #events: LiveEvents<ShoppingListLiveEvent>;

  constructor(events: LiveEvents<ShoppingListLiveEvent>) {
    this.#events = events;
  }

  listCreated(list: ChangedList): void {
    this.#events.publish({ type: listCreatedEvent.type, listId: list.id }, audienceOf(list));
  }

  listRenamed(list: ChangedList): void {
    this.#events.publish({ type: listRenamedEvent.type, listId: list.id }, audienceOf(list));
  }

  /** Every member with view now sees the list, so they all hear of it, whatever it was before. */
  listShown(list: ChangedList): void {
    this.#events.publish({ type: listShownEvent.type, listId: list.id }, everyoneWithView);
  }

  listArchived(list: ChangedList): void {
    this.#events.publish({ type: listArchivedEvent.type, listId: list.id }, audienceOf(list));
  }

  listRestored(list: ChangedList): void {
    this.#events.publish({ type: listRestoredEvent.type, listId: list.id }, audienceOf(list));
  }

  listDeleted(list: ChangedList): void {
    this.#events.publish({ type: listDeletedEvent.type, listId: list.id }, audienceOf(list));
  }

  itemAdded(list: ChangedList, itemId: string): void {
    this.#events.publish({ type: itemAddedEvent.type, listId: list.id, itemId }, audienceOf(list));
  }

  itemTicked(list: ChangedList, itemId: string): void {
    this.#events.publish({ type: itemTickedEvent.type, listId: list.id, itemId }, audienceOf(list));
  }

  itemUnticked(list: ChangedList, itemId: string): void {
    this.#events.publish(
      { type: itemUntickedEvent.type, listId: list.id, itemId },
      audienceOf(list),
    );
  }

  itemChanged(list: ChangedList, itemId: string): void {
    this.#events.publish(
      { type: itemChangedEvent.type, listId: list.id, itemId },
      audienceOf(list),
    );
  }

  itemDeleted(list: ChangedList, itemId: string): void {
    this.#events.publish(
      { type: itemDeletedEvent.type, listId: list.id, itemId },
      audienceOf(list),
    );
  }

  boughtItemsCleared(list: ChangedList): void {
    this.#events.publish({ type: boughtItemsClearedEvent.type, listId: list.id }, audienceOf(list));
  }

  /** The order is the family's, so it reaches everyone with view whatever lists they see. */
  categoryOrderChanged(): void {
    this.#events.publish({ type: categoryOrderChangedEvent.type }, everyoneWithView);
  }
}
