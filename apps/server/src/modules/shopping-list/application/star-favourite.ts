import { randomUUID } from "node:crypto";
import { newFavourite, type Favourite } from "../domain/favourite.ts";
import type { Clock } from "../ports/clock.ts";
import type { ShoppingHistoryRepository } from "../ports/shopping-history-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * Stars a name as one of the family's favourites. A name starred already (trimmed, whatever the
 * case) keeps its first favourite. Tells no one: favourites aren't live.
 */
export class StarFavourite {
  readonly #history: ShoppingHistoryRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly history: ShoppingHistoryRepository;
    readonly clock: Clock;
  }) {
    this.#history = dependencies.history;
    this.#clock = dependencies.clock;
  }

  /** The favourite as it is now. Throws `InvalidName` for a name breaking the item name rules. */
  execute(actor: Actor, name: string): Favourite {
    return this.#history.star(
      newFavourite({ id: randomUUID(), familyId: actor.familyId, name, at: this.#clock.now() }),
    );
  }
}
