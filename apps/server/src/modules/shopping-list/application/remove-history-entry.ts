import { ShoppingHistoryEntryNotFound } from "../domain/errors.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * Removes an entry from the family's history, so it is suggested no more until bought again; a
 * favourite of the same name stays. Tells no one: the history isn't live.
 */
export class RemoveHistoryEntry {
  readonly #history: ShoppingHistoryRepository;

  constructor(dependencies: { readonly history: ShoppingHistoryRepository }) {
    this.#history = dependencies.history;
  }

  /** Throws `ShoppingHistoryEntryNotFound` for an entry that isn't the family's. */
  execute(actor: Actor, entryId: string): void {
    if (!this.#history.removeEntry(actor.familyId, entryId)) {
      throw new ShoppingHistoryEntryNotFound();
    }
  }
}
