import {
  SHOPPING_LIST_MODULE_KEY,
  shoppingListEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { shoppingListQueryKey, shoppingListsQueryKey } from "../../api/shopping-list.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { ListPage } from "./list-page.tsx";
import { ListsPage } from "./lists-page.tsx";

/**
 * The queries an event of the module makes out of date, each event naming the list it touched:
 * the lists, whose names and open item counts show on the lists screen, and that list. The list's
 * id is read through the event's own schema, so a malformed event refetches the lists alone rather
 * than a made-up key.
 */
function listQueries(definition: (typeof shoppingListEvents)[number]) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [shoppingListsQueryKey, shoppingListQueryKey(parsed.data.listId)]
      : [shoppingListsQueryKey];
  };
}

/** Shared shopping lists: the lists at `/shopping-list`, each list at `/shopping-list/<id>`. */
export const shoppingListSurface: WebSurface = {
  key: SHOPPING_LIST_MODULE_KEY,
  navLabelKey: `${SHOPPING_LIST_MODULE_KEY}:name`,
  navIcon: "shopping-cart",
  routes: (parent) => {
    const listsRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      component: ListsPage,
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
    return [listsRoute, listRoute];
  },
  liveQueries: Object.fromEntries(
    shoppingListEvents.map((definition) => [definition.type, listQueries(definition)]),
  ),
};
