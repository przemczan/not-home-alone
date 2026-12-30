import {
  LOCATION_MODULE_KEY,
  mapChangedEvent,
  memberHiddenEvent,
  memberShownEvent,
  ownLocationChangedEvent,
  placeChangedEvent,
  placeDeletedEvent,
  positionChangedEvent,
  remindersChangedEvent,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  locationConnectionsQueryKey,
  locationHistoryQueryKey,
  locationMapQueryKey,
  locationMembersQueryKey,
  locationPlaceAlertsQueryKey,
  locationPlacesQueryKey,
  locationRemindersQueryKey,
  locationSharingQueryKey,
} from "../../api/location.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { HistoryPage } from "./history-page.tsx";
import { LocationSettingsPage } from "./location-settings-page.tsx";
import { MapPage } from "./map-page.tsx";
import { EditPlacePage, NewPlacePage } from "./place-form-page.tsx";
import { PlacePage } from "./place-page.tsx";
import { LocationPlacePicker } from "./place-picker.tsx";
import { PlacesPage } from "./places-page.tsx";
import {
  validateHistorySearch,
  validateMapSearch,
  type HistorySearch,
  type MapSearch,
} from "./paths.ts";
import { ReminderItemActionDialog } from "./reminder-dialog.tsx";
import { RemindersPage } from "./reminders-page.tsx";
import { SharingPage } from "./sharing-page.tsx";
import { LocationTodayCard } from "./today-card.tsx";

/**
 * A member's position or the state the viewer is shown of them changed: the map, and that member's
 * history, of any day. Events carry ids only, so the screens refetch. A malformed event refetches
 * the map and every history rather than a made-up key.
 */
function memberQueries(
  definition: typeof memberShownEvent | typeof memberHiddenEvent | typeof positionChangedEvent,
) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [locationMembersQueryKey, [...locationHistoryQueryKey, parsed.data.memberId]]
      : [locationMembersQueryKey, locationHistoryQueryKey];
  };
}

/**
 * The state the viewer is shown of a member changed: also whether the viewer's reminders about them
 * can work.
 */
function memberStateQueries(definition: typeof memberShownEvent | typeof memberHiddenEvent) {
  const queries = memberQueries(definition);
  return (event: LiveEvent): readonly QueryKey[] => [...queries(event), locationRemindersQueryKey];
}

/**
 * A place was added, changed or deleted: the places, the caller's alerts (a deleted place's go
 * with it), the caller's reminders, which may be at it, the map's members, whose place names come
 * from the places, and what connections are told, as the place may be ticked for them.
 */
const placeQueries = (): readonly QueryKey[] => [
  locationPlacesQueryKey,
  locationPlaceAlertsQueryKey,
  locationRemindersQueryKey,
  locationMembersQueryKey,
  locationConnectionsQueryKey,
];

/** The member's own location settings changed on any of their devices. */
const ownLocationQueries = (): readonly QueryKey[] => [
  locationSharingQueryKey,
  locationConnectionsQueryKey,
  locationMembersQueryKey,
];

/**
 * The map the apps draw changed, its source or its map file: the map's description, which draws it
 * again, and the members, whose road and area names come from the map file only while it is drawn.
 */
const mapQueries = (): readonly QueryKey[] => [locationMapQueryKey, locationMembersQueryKey];

/**
 * Location: the family map at `/location?member=…`, a member's history at
 * `/location/members/<id>/history?day=…`, the family's places at `/location/places` (a place at
 * `/location/places/<id>`), the member's own reminders at `/location/reminders` (one open over the
 * list at `/location/reminders/<id>`), their own sharing at `/location/sharing`, and the family's
 * settings, an admin's, at `/location/settings`.
 */
export const locationSurface: WebSurface = {
  key: LOCATION_MODULE_KEY,
  navLabelKey: `${LOCATION_MODULE_KEY}:name`,
  summaryKey: `${LOCATION_MODULE_KEY}:summary`,
  navIcon: "map-pin",
  routes: (parent) => {
    const mapRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      validateSearch: validateMapSearch,
      component: MapRoute,
    });
    // Return types given, so the routes' types don't depend on the components reading them.
    function MapRoute(): ReactNode {
      // Typed here, as the router's types know the platform's routes alone.
      const search: MapSearch = mapRoute.useSearch();
      return <MapPage memberId={search.member} />;
    }
    const historyRoute = createRoute({
      getParentRoute: () => parent,
      path: "members/$memberId/history",
      validateSearch: validateHistorySearch,
      component: HistoryRoute,
    });
    function HistoryRoute(): ReactNode {
      const { memberId } = historyRoute.useParams();
      const search: HistorySearch = historyRoute.useSearch();
      const id: string = memberId;
      return <HistoryPage key={id} memberId={id} day={search.day} />;
    }
    const placeRoute = createRoute({
      getParentRoute: () => parent,
      path: "places/$placeId",
      component: PlaceRoute,
    });
    function PlaceRoute(): ReactNode {
      const { placeId } = placeRoute.useParams();
      const id: string = placeId;
      return <PlacePage key={id} placeId={id} />;
    }
    const editPlaceRoute = createRoute({
      getParentRoute: () => parent,
      path: "places/$placeId/edit",
      component: EditPlaceRoute,
    });
    function EditPlaceRoute(): ReactNode {
      const { placeId } = editPlaceRoute.useParams();
      const id: string = placeId;
      return <EditPlacePage key={id} placeId={id} />;
    }
    // The page is the parent's, so opening and closing a reminder keeps the list under it.
    const remindersRoute = createRoute({
      getParentRoute: () => parent,
      path: "reminders",
      component: RemindersPage,
    });
    remindersRoute.addChildren([
      createRoute({ getParentRoute: () => remindersRoute, path: "$reminderId" }),
    ]);
    return [
      mapRoute,
      historyRoute,
      createRoute({ getParentRoute: () => parent, path: "places", component: PlacesPage }),
      createRoute({ getParentRoute: () => parent, path: "places/new", component: NewPlacePage }),
      placeRoute,
      editPlaceRoute,
      remindersRoute,
      createRoute({ getParentRoute: () => parent, path: "sharing", component: SharingPage }),
      createRoute({
        getParentRoute: () => parent,
        path: "settings",
        component: LocationSettingsPage,
      }),
    ];
  },
  todayCard: LocationTodayCard,
  settingsScreen: LocationSettingsPage,
  // The family's places, for another module's form, such as a Calendar event's place; seeing them
  // needs view, as the places list does.
  placePicker: { needs: "view", Picker: LocationPlacePicker },
  // "Remind me at a place" on other modules' items. Only its owner sees a reminder, so it takes
  // private items too.
  itemAction: {
    labelKey: `${LOCATION_MODULE_KEY}:reminders.itemAction`,
    icon: "bell-plus",
    needs: "view",
    takesPrivateItems: true,
    Dialog: ReminderItemActionDialog,
  },
  liveQueries: {
    [positionChangedEvent.type]: memberQueries(positionChangedEvent),
    [memberShownEvent.type]: memberStateQueries(memberShownEvent),
    [memberHiddenEvent.type]: memberStateQueries(memberHiddenEvent),
    [placeChangedEvent.type]: placeQueries,
    [placeDeletedEvent.type]: placeQueries,
    [mapChangedEvent.type]: mapQueries,
    [remindersChangedEvent.type]: () => [locationRemindersQueryKey],
    [ownLocationChangedEvent.type]: ownLocationQueries,
  },
};
