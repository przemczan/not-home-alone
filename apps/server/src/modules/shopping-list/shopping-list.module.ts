import {
  SHOPPING_LIST_MODULE_KEY,
  shoppingListEvents,
  shoppingListRoutes,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { shoppingListAssistantActions } from "./adapters/assistant/shopping-list-actions.ts";
import { shoppingListRouteHandlers } from "./adapters/http/shopping-list-handlers.ts";
import { LiveShoppingListChanges } from "./adapters/live-updates/live-shopping-list-changes.ts";
import {
  deleteMemberShoppingData,
  deleteShoppingListData,
  SqliteShoppingListRepository,
} from "./adapters/sqlite/sqlite-shopping-list-repository.ts";
import { SqliteAppliedChanges } from "./adapters/sqlite/sqlite-applied-changes.ts";
import { SqliteShoppingHistoryRepository } from "./adapters/sqlite/sqlite-shopping-history-repository.ts";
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
import { ListSuggestions } from "./application/list-suggestions.ts";
import { PinList } from "./application/pin-list.ts";
import { RemoveHistoryEntry } from "./application/remove-history-entry.ts";
import { RenameList } from "./application/rename-list.ts";
import { RestoreList } from "./application/restore-list.ts";
import { ShareList } from "./application/share-list.ts";
import { ShoppingListLinkTarget } from "./application/shopping-list-link-target.ts";
import { ShoppingListSearch } from "./application/shopping-list-search.ts";
import { StarFavourite } from "./application/star-favourite.ts";
import { TickItem } from "./application/tick-item.ts";
import { UnpinList } from "./application/unpin-list.ts";
import { UnstarFavourite } from "./application/unstar-favourite.ts";
import { UntickItem } from "./application/untick-item.ts";

/**
 * The composition root of the shopping list: shared and private lists and their items, and the
 * family's history and favourites (docs/shopping-list/spec.md).
 */
export function createShoppingListModule(platform: ModulePlatform): ModuleDefinition {
  const madeThrough = platform.madeThrough.of(SHOPPING_LIST_MODULE_KEY);
  const lists = new SqliteShoppingListRepository(platform.database.db, madeThrough);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveShoppingListChanges(platform.liveEvents);
  const history = new SqliteShoppingHistoryRepository(platform.database.db);
  const writing = { lists, transactions, changes, clock: platform.clock };
  // Adds, ticks, unticks and item edits may come from a device's offline outbox, sent again after
  // a dropped answer (docs/live-updates/spec.md, Offline shopping list).
  const offline = { ...writing, applied: new SqliteAppliedChanges(platform.database.db) };
  // The history and favourites aren't live (docs/live-updates/spec.md), so their services get no
  // `changes`.
  const remembering = { history, transactions, clock: platform.clock };
  const listLists = new ListLists(lists);
  const getList = new GetList(lists);
  const addItem = new AddItem(offline);

  return {
    key: SHOPPING_LIST_MODULE_KEY,
    nameKey: "name",
    // docs/accounts-and-access/spec.md, role defaults per module: everyone edits the lists.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: shoppingListRouteHandlers({
      listLists,
      getList,
      createList: new CreateList(writing),
      renameList: new RenameList(writing),
      addItem,
      tickItem: new TickItem({ ...offline, history }),
      untickItem: new UntickItem(offline),
      addItems: new AddItems(offline),
      editItem: new EditItem(offline),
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
      listSuggestions: new ListSuggestions(remembering),
      removeHistoryEntry: new RemoveHistoryEntry(remembering),
      starFavourite: new StarFavourite(remembering),
      unstarFavourite: new UnstarFavourite(remembering),
      madeThrough,
    }),
    eventTypes: shoppingListEvents,
    // The lists with items still to buy (docs/shopping-list/spec.md#today-card).
    todayCards: [
      {
        key: "to-buy",
        reads: [shoppingListRoutes.listShoppingLists, shoppingListRoutes.getShoppingList],
      },
    ],
    linkTarget: new ShoppingListLinkTarget(lists),
    search: new ShoppingListSearch(lists, madeThrough),
    assistant: shoppingListAssistantActions({ listLists, getList, addItem, madeThrough }),
    // A removed member's private lists go, with their items and pins, and so do their own pins.
    // Their shared lists and items stay under their name marked removed
    // (docs/modules/decisions/0012-removed-member-handler.md); those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it. It
    // keeps no files and sends no live events.
    memberRemoved: ({ tx, familyId, memberId }) => {
      madeThrough.removed(deleteMemberShoppingData(tx, familyId, memberId));
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteShoppingListData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
