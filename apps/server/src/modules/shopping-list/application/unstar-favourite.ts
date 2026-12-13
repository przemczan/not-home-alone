import { ShoppingFavouriteNotFound } from "../domain/errors.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { Actor } from "./actor.ts";

/** Unstars one of the family's favourites; its history entry stays. Tells no one. */
export class UnstarFavourite {
  readonly #history: ShoppingHistoryRepository;

  constructor(dependencies: { readonly history: ShoppingHistoryRepository }) {
    this.#history = dependencies.history;
  }

  /** Throws `ShoppingFavouriteNotFound` for a favourite that isn't the family's. */
  execute(actor: Actor, favouriteId: string): void {
    if (!this.#history.unstar(actor.familyId, favouriteId)) throw new ShoppingFavouriteNotFound();
  }
}
