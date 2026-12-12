import {
  problemTypes,
  shoppingListRoutes,
  type ShoppingItem as ShoppingItemBody,
  type ShoppingList as ShoppingListBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { AddItem } from "../../application/add-item.ts";
import type { CreateList } from "../../application/create-list.ts";
import type { GetList } from "../../application/get-list.ts";
import type { ListLists } from "../../application/list-lists.ts";
import type { RenameList } from "../../application/rename-list.ts";
import type { TickItem } from "../../application/tick-item.ts";
import type { UntickItem } from "../../application/untick-item.ts";
import type { ShoppingItem } from "../../domain/shopping-item.ts";
import type { ShoppingListSummary } from "../../domain/shopping-list.ts";
import { answeringProblems } from "./problems.ts";

export interface ShoppingListServices {
  readonly listLists: ListLists;
  readonly getList: GetList;
  readonly createList: CreateList;
  readonly renameList: RenameList;
  readonly addItem: AddItem;
  readonly tickItem: TickItem;
  readonly untickItem: UntickItem;
}

/** The module's seven routes, each answered by its application service. */
export function shoppingListRouteHandlers(services: ShoppingListServices): ModuleRoute[] {
  return [
    moduleRoute(shoppingListRoutes.listShoppingLists, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { lists: services.listLists.execute(actorOf(context)).map(listBody) },
      })),
    ),
    moduleRoute(shoppingListRoutes.createShoppingList, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: listBody(services.createList.execute(actorOf(context), body.name)),
      })),
    ),
    moduleRoute(shoppingListRoutes.getShoppingList, async ({ params }, context) =>
      answeringProblems(() => {
        const { summary, items } = services.getList.execute(actorOf(context), params.listId);
        return { status: 200, body: { list: listBody(summary), items: items.map(itemBody) } };
      }),
    ),
    moduleRoute(shoppingListRoutes.renameShoppingList, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: listBody(services.renameList.execute(actorOf(context), params.listId, body.name)),
      })),
    ),
    moduleRoute(shoppingListRoutes.addShoppingItem, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: itemBody(services.addItem.execute(actorOf(context), params.listId, body.name)),
      })),
    ),
    moduleRoute(shoppingListRoutes.tickShoppingItem, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: itemBody(services.tickItem.execute(actorOf(context), params.itemId)),
      })),
    ),
    moduleRoute(shoppingListRoutes.untickShoppingItem, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: itemBody(services.untickItem.execute(actorOf(context), params.itemId)),
      })),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  return { familyId: context.caller.familyId, memberId: context.caller.memberId };
}

function listBody({ list, openItemCount }: ShoppingListSummary): ShoppingListBody {
  return {
    id: list.id,
    name: list.name,
    ownerId: list.ownerId,
    createdAt: list.createdAt.toISOString(),
    openItemCount,
  };
}

function itemBody(item: ShoppingItem): ShoppingItemBody {
  return {
    id: item.id,
    name: item.name,
    addedBy: item.addedBy,
    addedAt: item.addedAt.toISOString(),
    boughtBy: item.bought?.by ?? null,
    boughtAt: item.bought?.at.toISOString() ?? null,
  };
}
