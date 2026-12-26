import {
  problemTypes,
  shoppingListRoutes,
  type ShoppingFavourite as ShoppingFavouriteBody,
  type ShoppingItem as ShoppingItemBody,
  type ShoppingList as ShoppingListBody,
  type ShoppingSuggestion as ShoppingSuggestionBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import {
  moduleRoute,
  type ItemMadeThrough,
  type ItemsMadeThrough,
  type ModuleRoute,
} from "../../../../platform/modules/index.ts";
import type { Actor, Viewer } from "../../application/actor.ts";
import type { AddItem } from "../../application/add-item.ts";
import type { AddItems } from "../../application/add-items.ts";
import type { ArchiveList } from "../../application/archive-list.ts";
import type { ChangeCategoryOrder } from "../../application/change-category-order.ts";
import type { ClearBoughtItems } from "../../application/clear-bought-items.ts";
import type { CreateList } from "../../application/create-list.ts";
import type { DeleteItem } from "../../application/delete-item.ts";
import type { DeleteList } from "../../application/delete-list.ts";
import type { EditItem } from "../../application/edit-item.ts";
import type { GetCategoryOrder } from "../../application/get-category-order.ts";
import type { GetList } from "../../application/get-list.ts";
import type { ListLists } from "../../application/list-lists.ts";
import type { ListSuggestions } from "../../application/list-suggestions.ts";
import type { PinList } from "../../application/pin-list.ts";
import type { RemoveHistoryEntry } from "../../application/remove-history-entry.ts";
import type { RenameList } from "../../application/rename-list.ts";
import type { RestoreList } from "../../application/restore-list.ts";
import type { ShareList } from "../../application/share-list.ts";
import type { StarFavourite } from "../../application/star-favourite.ts";
import type { TickItem } from "../../application/tick-item.ts";
import type { UnpinList } from "../../application/unpin-list.ts";
import type { UnstarFavourite } from "../../application/unstar-favourite.ts";
import type { UntickItem } from "../../application/untick-item.ts";
import type { Favourite } from "../../domain/favourite.ts";
import type { ShoppingItem } from "../../domain/shopping-item.ts";
import type { ShoppingListSummary } from "../../domain/shopping-list.ts";
import type { Suggestion } from "../../domain/suggestions.ts";
import { answeringProblems } from "./problems.ts";

export interface ShoppingListServices {
  readonly listLists: ListLists;
  readonly getList: GetList;
  readonly createList: CreateList;
  readonly renameList: RenameList;
  readonly addItem: AddItem;
  readonly tickItem: TickItem;
  readonly untickItem: UntickItem;
  readonly addItems: AddItems;
  readonly editItem: EditItem;
  readonly deleteItem: DeleteItem;
  readonly clearBoughtItems: ClearBoughtItems;
  readonly getCategoryOrder: GetCategoryOrder;
  readonly changeCategoryOrder: ChangeCategoryOrder;
  readonly shareList: ShareList;
  readonly archiveList: ArchiveList;
  readonly restoreList: RestoreList;
  readonly deleteList: DeleteList;
  readonly pinList: PinList;
  readonly unpinList: UnpinList;
  readonly listSuggestions: ListSuggestions;
  readonly removeHistoryEntry: RemoveHistoryEntry;
  readonly starFavourite: StarFavourite;
  readonly unstarFavourite: UnstarFavourite;
  /** Which connection each item was added and last changed through. */
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
}

/** The module's twenty-three routes, each answered by its application service. */
export function shoppingListRouteHandlers(services: ShoppingListServices): ModuleRoute[] {
  // Each item with what it was made through, read for all of them at once.
  const itemBodiesOf = (items: readonly ShoppingItem[]): ShoppingItemBody[] => {
    const madeThrough = services.madeThrough.of(items.map((item) => item.id));
    return items.map((item) => itemBody(item, madeThrough.get(item.id)));
  };
  const itemBodyOf = (item: ShoppingItem): ShoppingItemBody =>
    itemBody(item, services.madeThrough.of([item.id]).get(item.id));
  return [
    moduleRoute(shoppingListRoutes.listShoppingLists, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { lists: services.listLists.execute(viewerOf(context)).map(listBody) },
      })),
    ),
    moduleRoute(shoppingListRoutes.createShoppingList, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: listBody(
          services.createList.execute(
            actorOf(context),
            body.name,
            body.private === true ? "private" : "shared",
          ),
        ),
      })),
    ),
    moduleRoute(shoppingListRoutes.getShoppingList, async ({ params }, context) =>
      answeringProblems(() => {
        const { summary, items } = services.getList.execute(viewerOf(context), params.listId);
        return { status: 200, body: { list: listBody(summary), items: itemBodiesOf(items) } };
      }),
    ),
    moduleRoute(shoppingListRoutes.renameShoppingList, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.renameList.execute(actorOf(context), params.listId, body.name)),
      })),
    ),
    moduleRoute(shoppingListRoutes.addShoppingItem, async ({ params, body }, context) =>
      answeringProblems(() => {
        const { id, ...fields } = body;
        return {
          status: 201,
          body: itemBodyOf(services.addItem.execute(actorOf(context), params.listId, fields, id)),
        };
      }),
    ),
    moduleRoute(shoppingListRoutes.addShoppingItems, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          items: itemBodiesOf(
            services.addItems.execute(
              actorOf(context),
              params.listId,
              body.names.map((entry) => (typeof entry === "string" ? { name: entry } : entry)),
            ),
          ),
        },
      })),
    ),
    moduleRoute(shoppingListRoutes.editShoppingItem, async ({ params, headers, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: itemBodyOf(
          services.editItem.execute(
            actorOf(context),
            params.itemId,
            body,
            headers["idempotency-key"],
          ),
        ),
      })),
    ),
    moduleRoute(shoppingListRoutes.deleteShoppingItem, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteItem.execute(actorOf(context), params.itemId);
        return { status: 204 };
      }),
    ),
    moduleRoute(shoppingListRoutes.clearBoughtShoppingItems, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          clearedCount: services.clearBoughtItems.execute(
            actorOf(context),
            params.listId,
            body?.itemIds,
          ),
        },
      })),
    ),
    moduleRoute(shoppingListRoutes.getShoppingCategoryOrder, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { categories: services.getCategoryOrder.execute(actorOf(context)) },
      })),
    ),
    moduleRoute(shoppingListRoutes.changeShoppingCategoryOrder, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          categories: services.changeCategoryOrder.execute(actorOf(context), body.categories),
        },
      })),
    ),
    moduleRoute(shoppingListRoutes.tickShoppingItem, async ({ params, headers }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: itemBodyOf(
          services.tickItem.execute(actorOf(context), params.itemId, headers["idempotency-key"]),
        ),
      })),
    ),
    moduleRoute(shoppingListRoutes.untickShoppingItem, async ({ params, headers }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: itemBodyOf(
          services.untickItem.execute(actorOf(context), params.itemId, headers["idempotency-key"]),
        ),
      })),
    ),
    moduleRoute(shoppingListRoutes.shareShoppingList, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.shareList.execute(actorOf(context), params.listId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.archiveShoppingList, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.archiveList.execute(actorOf(context), params.listId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.restoreShoppingList, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.restoreList.execute(actorOf(context), params.listId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.deleteShoppingList, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteList.execute(actorOf(context), params.listId);
        return { status: 204 };
      }),
    ),
    moduleRoute(shoppingListRoutes.pinShoppingList, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.pinList.execute(actorOf(context), params.listId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.unpinShoppingList, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.unpinList.execute(actorOf(context), params.listId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.getShoppingSuggestions, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          suggestions: services.listSuggestions.execute(actorOf(context)).map(suggestionBody),
        },
      })),
    ),
    moduleRoute(shoppingListRoutes.removeShoppingHistoryEntry, async ({ params }, context) =>
      answeringProblems(() => {
        services.removeHistoryEntry.execute(actorOf(context), params.entryId);
        return { status: 204 };
      }),
    ),
    moduleRoute(shoppingListRoutes.starShoppingFavourite, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: favouriteBody(services.starFavourite.execute(actorOf(context), body.name)),
      })),
    ),
    moduleRoute(shoppingListRoutes.unstarShoppingFavourite, async ({ params }, context) =>
      answeringProblems(() => {
        services.unstarFavourite.execute(actorOf(context), params.favouriteId);
        return { status: 204 };
      }),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

/** Who a route open to connections answers: the member, or the integration session. */
function viewerOf(context: RequestContext): Viewer {
  if (context.connection === null) return actorOf(context);
  return { familyId: context.connection.familyId, memberId: null };
}

function listBody({
  list,
  openItemCount,
  boughtItemCount,
  pinned,
}: ShoppingListSummary): ShoppingListBody {
  return {
    id: list.id,
    name: list.name,
    ownerId: list.ownerId,
    createdAt: list.createdAt.toISOString(),
    openItemCount,
    boughtItemCount,
    private: list.visibility === "private",
    archivedAt: list.archivedAt?.toISOString() ?? null,
    pinned,
  };
}

function itemBody(item: ShoppingItem, madeThrough: ItemMadeThrough | undefined): ShoppingItemBody {
  return {
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
    category: item.category,
    note: item.note,
    addedBy: item.addedBy,
    addedAt: item.addedAt.toISOString(),
    boughtBy: item.bought?.by ?? null,
    boughtAt: item.bought?.at.toISOString() ?? null,
    ...madeThrough,
  };
}

function suggestionBody(suggestion: Suggestion): ShoppingSuggestionBody {
  return { ...suggestion, lastBoughtAt: suggestion.lastBoughtAt?.toISOString() ?? null };
}

function favouriteBody(favourite: Favourite): ShoppingFavouriteBody {
  return { id: favourite.id, name: favourite.name, starredAt: favourite.starredAt.toISOString() };
}
