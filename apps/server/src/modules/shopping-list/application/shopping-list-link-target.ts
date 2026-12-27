import type {
  LinkedItem,
  LinkTargetContext,
  ModuleLinkTarget,
} from "../../../platform/modules/index.ts";
import { shoppingListPath } from "../domain/shopping-list-path.ts";
import { canSee } from "../domain/shopping-list.ts";
import type { ShoppingListRepository } from "../ports/shopping-list-repository.ts";

/**
 * How links to shopping lists resolve (docs/modules/decisions/0017-links-as-built.md): a list the
 * member sees by the list's own rule, shared or their own private one. An archived list still
 * resolves, as its screen still opens.
 */
export class ShoppingListLinkTarget implements ModuleLinkTarget {
  readonly #lists: ShoppingListRepository;

  constructor(lists: ShoppingListRepository) {
    this.#lists = lists;
  }

  resolve({ familyId, member, itemId }: LinkTargetContext): LinkedItem | undefined {
    const list = this.#lists.findList(familyId, itemId);
    if (list === undefined || !canSee(list, member.memberId)) return undefined;
    return { title: list.name, path: shoppingListPath(list.id) };
  }
}
