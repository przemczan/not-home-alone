import type {
  FoundItem,
  ItemsMadeThrough,
  ModuleSearch,
  SearchContext,
} from "../../../platform/modules/index.ts";
import { nameMatches, normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import { shoppingListPath } from "../domain/shopping-list-path.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";

/**
 * Shopping lists in the search across modules: the lists the member sees by name, and the items
 * still to buy on those not archived. A found item points at its list, which holds it.
 */
export class ShoppingListSearch implements ModuleSearch {
  readonly #lists: ShoppingListRepository;
  readonly #madeThrough: Pick<ItemsMadeThrough, "of">;

  constructor(lists: ShoppingListRepository, madeThrough: Pick<ItemsMadeThrough, "of">) {
    this.#lists = lists;
    this.#madeThrough = madeThrough;
  }

  /** Lists by name before items, newest first; archived lists last. */
  find({ familyId, member, query, limit }: SearchContext): readonly FoundItem[] {
    const words = wordsOf(normalisedName(query));
    const matches = (name: string): boolean => nameMatches(normalisedName(name), words);
    const seen = this.#lists
      .listSummaries(familyId, member.memberId)
      .map(({ list }) => list)
      .toReversed();
    const open = seen.filter((list) => list.archivedAt === null);
    const named = (lists: typeof seen): FoundItem[] =>
      lists
        .filter((list) => matches(list.name))
        .map((list) => ({
          kind: "shopping-list",
          itemId: list.id,
          title: list.name,
          path: shoppingListPath(list.id),
          text: "",
          writer: { kind: "member", memberId: list.ownerId },
        }));
    const items = open
      .flatMap((list) =>
        this.#lists
          .itemsOf(familyId, list.id)
          .filter((item) => item.bought === null && matches(item.name))
          .map((item) => ({ list, item })),
      )
      .toSorted((first, second) => second.item.addedAt.getTime() - first.item.addedAt.getTime())
      .slice(0, limit);
    const madeThrough = this.#madeThrough.of(items.map(({ item }) => item.id));
    return [
      ...named(open),
      ...items.map(({ list, item }): FoundItem => ({
        kind: "shopping-list",
        itemId: list.id,
        title: item.name,
        path: shoppingListPath(list.id),
        text: `On the list: ${list.name}`,
        writer: { kind: "member", memberId: item.addedBy, madeThrough: madeThrough.get(item.id) },
      })),
      ...named(seen.filter((list) => list.archivedAt !== null)),
    ].slice(0, limit);
  }
}
