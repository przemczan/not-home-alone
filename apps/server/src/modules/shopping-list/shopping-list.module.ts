import { SHOPPING_LIST_MODULE_KEY, shoppingListEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { shoppingListRouteHandlers } from "./adapters/http/shopping-list-handlers.ts";
import { LiveShoppingListChanges } from "./adapters/live-updates/live-shopping-list-changes.ts";
import {
  deleteMemberShoppingData,
  deleteShoppingListData,
  SqliteShoppingListRepository,
} from "./adapters/sqlite/sqlite-shopping-list-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddItem } from "./application/add-item.ts";
import { AddItems } from "./application/add-items.ts";
import { ArchiveList } from "./application/archive-list.ts";
import { ChangeCategoryOrder } from "./application/change-category-order.ts";
import { ClearBoughtItems } from "./application/clear-bought-items.ts";
import { CreateList } from "./application/create-list.ts";
import { DeleteItem } from "./application/delete-item.ts";
import { DeleteList } from "./application/delete-list.ts";
import { EditItem } from "./application/edit-item.ts";
import { GetCategoryOrder } from "./application/get-category-order.ts";
import { GetList } from "./application/get-list.ts";
import { ListLists } from "./application/list-lists.ts";
import { PinList } from "./application/pin-list.ts";
import { RenameList } from "./application/rename-list.ts";
import { RestoreList } from "./application/restore-list.ts";
import { ShareList } from "./application/share-list.ts";
import { TickItem } from "./application/tick-item.ts";
import { UnpinList } from "./application/unpin-list.ts";
import { UntickItem } from "./application/untick-item.ts";

/**
 * The composition root of the shopping list: shared and private lists and their items
 * (docs/shopping-list/spec.md).
 */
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
      shareList: new ShareList(writing),
      archiveList: new ArchiveList(writing),
      restoreList: new RestoreList(writing),
      deleteList: new DeleteList(writing),
      pinList: new PinList(writing),
      unpinList: new UnpinList(writing),
    }),
    eventTypes: shoppingListEvents,
    // A removed member's private lists go, with their items and pins, and so do their own pins.
    // Their shared lists and items stay under their name marked removed
    // (docs/modules/decisions/0012-removed-member-handler.md); those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it. It
    // keeps no files and sends no live events.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteMemberShoppingData(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteShoppingListData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
