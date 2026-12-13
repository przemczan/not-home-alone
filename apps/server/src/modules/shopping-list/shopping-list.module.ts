import { SHOPPING_LIST_MODULE_KEY, shoppingListEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { shoppingListRouteHandlers } from "./adapters/http/shopping-list-handlers.ts";
import { LiveShoppingListChanges } from "./adapters/live-updates/live-shopping-list-changes.ts";
import {
  deleteShoppingListData,
  SqliteShoppingListRepository,
} from "./adapters/sqlite/sqlite-shopping-list-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddItem } from "./application/add-item.ts";
import { AddItems } from "./application/add-items.ts";
import { ChangeCategoryOrder } from "./application/change-category-order.ts";
import { ClearBoughtItems } from "./application/clear-bought-items.ts";
import { CreateList } from "./application/create-list.ts";
import { DeleteItem } from "./application/delete-item.ts";
import { EditItem } from "./application/edit-item.ts";
import { GetCategoryOrder } from "./application/get-category-order.ts";
import { GetList } from "./application/get-list.ts";
import { ListLists } from "./application/list-lists.ts";
import { RenameList } from "./application/rename-list.ts";
import { TickItem } from "./application/tick-item.ts";
import { UntickItem } from "./application/untick-item.ts";

/** The composition root of the shopping list: shared lists and their items (docs/shopping-list/spec.md). */
export function createShoppingListModule(platform: ModulePlatform): ModuleDefinition {
  const lists = new SqliteShoppingListRepository(platform.database.db);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveShoppingListChanges(platform.liveEvents);
  const writing = { lists, transactions, changes, clock: platform.clock };

  return {
    key: SHOPPING_LIST_MODULE_KEY,
    nameKey: "name",
    // docs/accounts-and-access/spec.md, role defaults per module: everyone edits the lists.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: shoppingListRouteHandlers({
      listLists: new ListLists(lists),
      getList: new GetList(lists),
      createList: new CreateList(writing),
      renameList: new RenameList(writing),
      addItem: new AddItem(writing),
      tickItem: new TickItem(writing),
      untickItem: new UntickItem(writing),
      addItems: new AddItems(writing),
      editItem: new EditItem(writing),
      deleteItem: new DeleteItem(writing),
      clearBoughtItems: new ClearBoughtItems(writing),
      getCategoryOrder: new GetCategoryOrder(lists),
      changeCategoryOrder: new ChangeCategoryOrder(writing),
    }),
    eventTypes: shoppingListEvents,
    // Every list is shared for now, and a removed member's shared lists and items stay under their
    // name marked removed (docs/modules/decisions/0012-removed-member-handler.md), so nothing is
    // deleted. Private lists, a later part, will be deleted here. Their rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it.
    memberRemoved: () => noFilesToRemove,
    deleteData: ({ tx, familyId }) => {
      deleteShoppingListData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
