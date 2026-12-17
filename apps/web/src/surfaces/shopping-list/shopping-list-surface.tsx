import {
  categoryOrderChangedEvent,
  listDeletedEvent,
  SHOPPING_LIST_MODULE_KEY,
  shoppingListEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  shoppingCategoryOrderQueryKey,
  shoppingListQueriesKey,
  shoppingListQueryKey,
  shoppingListsQueryKey,
} from "../../api/shopping-list.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { CategoryOrderPage } from "./category-order-page.tsx";
import { HistoryPage } from "./history-page.tsx";
import { ListPage } from "./list-page.tsx";
import { ListsPage } from "./lists-page.tsx";
import { ShoppingListTodayCard } from "./today-card.tsx";

type ShoppingListEventDefinition = (typeof shoppingListEvents)[number];

/**
 * The queries an event of the module makes out of date. An event naming a list makes the lists
 * out of date, whose names and open item counts show on the lists screen, and that list. The list's
 * id is read through the event's own schema, so a malformed event refetches the lists alone rather
 * than a made-up key. A category order change regroups every list. A list deleted answers its
 * refetch not-found, which sends a member viewing it back to the lists (list-page.tsx); for
 * everyone else its query is dropped (`deletedListQueries`).
 */
function queriesOf(definition: ShoppingListEventDefinition) {
  if (definition === categoryOrderChangedEvent) {
    return (): readonly QueryKey[] => [shoppingCategoryOrderQueryKey, shoppingListQueriesKey];
  }
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success && "listId" in parsed.data
      ? [shoppingListsQueryKey, shoppingListQueryKey(parsed.data.listId)]
      : [shoppingListsQueryKey];
  };
}

/** A deleted list's own query, which no screen should open again on its cached copy. */
function deletedListQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = listDeletedEvent.schema.safeParse(event);
  return parsed.success ? [shoppingListQueryKey(parsed.data.listId)] : [];
}

/**
 * Shopping lists: the lists at `/shopping-list`, each list at `/shopping-list/<id>`, the family's
 * category order at `/shopping-list/categories`, and its favourites and history at
 * `/shopping-list/history`.
 */
export const shoppingListSurface: WebSurface = {
  key: SHOPPING_LIST_MODULE_KEY,
  navLabelKey: `${SHOPPING_LIST_MODULE_KEY}:name`,
  summaryKey: `${SHOPPING_LIST_MODULE_KEY}:summary`,
  navIcon: "shopping-cart",
  todayCard: ShoppingListTodayCard,
  routes: (parent) => {
    const listsRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      component: ListsPage,
    });
    // Fixed paths, so the router matches them before the list's `$listId`.
    const categoryOrderRoute = createRoute({
      getParentRoute: () => parent,
      path: "categories",
      component: CategoryOrderPage,
    });
    const historyRoute = createRoute({
      getParentRoute: () => parent,
      path: "history",
      component: HistoryPage,
    });
    const listRoute = createRoute({
      getParentRoute: () => parent,
      path: "$listId",
      component: ListRoute,
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function ListRoute(): ReactNode {
      const { listId } = listRoute.useParams();
      // Keyed by the list, so a rename or a typed item never carries over to another list.
      return <ListPage key={listId} listId={listId} />;
    }
    return [listsRoute, categoryOrderRoute, historyRoute, listRoute];
  },
  liveQueries: Object.fromEntries(
    shoppingListEvents.map((definition) => [definition.type, queriesOf(definition)]),
  ),
  liveRemovedQueries: { [listDeletedEvent.type]: deletedListQueries },
};
