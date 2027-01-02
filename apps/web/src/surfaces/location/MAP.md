# Location on the web: module map

The web surface of the Location module: the family map and history, places, reminders at a place, "Your location" and the admin's Location settings.

## Owns

- The registration in `location-surface.tsx` (`locationSurface`): routes, Today card, `placePicker`, the "Remind me at a place" `itemAction` and `liveQueries`.
- Web paths and their search parameters, in `paths.ts`.
- The map: `FamilyMap` picks the style and the states, `MaplibreMap` draws it, and `MapViewProps` in `map-view.ts` is the line between them.
- The member's own switch: `useOwnLocation` in `location-switch.ts`, and `TurnOnDialog`, `PauseDialog` and the other stop dialogs.
- What a member's position reads as: `useMemberLine`, `useAgo` and `isStale` in `member-location.tsx`.

## Talks to

- **Server**: Location's routes only through `apps/web/src/api/location.ts`, which holds every Location query key and mutation. The session, members and modules come from their own files in `api/`.
- **Shell**: `WebSurface`, `AdminGate`, `TodayCardFrame`, and `useItemActions`, which puts other modules' actions in a place's menu.
- **Calendar**: gets the family's places through the `placePicker` slot (`LocationPlacePicker`). Neither surface imports the other.
- **Members and Settings surfaces**: a Child's control is in `surfaces/members/location-control.tsx`, and Integrations reads ticked places in `use-ticked-places.ts`. Both use `api/location.ts`, not this folder.

## Traps

- `maplibre-map.tsx` and what it imports may take only types from `@nothomealone/contracts`, because a value import moves Zod into a chunk that runs before `zod-without-eval.ts` and breaks the CSP. See the comment at its top.
- A test that draws the map must mock `maplibre-map.tsx`, because jsdom has no WebGL. Its file then goes in `isolatedTestFiles` in `vitest.config.ts`, as `location-map.test.tsx` does.
- `maplibre.css` is imported by the lazy chunk and sits in the components layer, because unlayered MapLibre styles beat the utility classes and leave the map no height (commit 25f81c945).
- The built chunks must keep the `maplibre-` name prefix, because `ALLOWED_URLS` in `packages/design-system/test/no-cdn.test.ts` allows MapLibre's URLs only in files so named.
- A new style draws a new MapLibre map and keeps the old one until `load`. Overlays are added in `addOverlays`, so keep `mapStyle` referentially stable or every render redraws the map.
- "Try again" on a hosted map reloads the page, because a page keeps the CSP it loaded with and a provider picked since is not yet allowed (`FamilyMap`).
- Do not read `sharing.stopped` or `sharing.pausedUntil` to decide On, Paused or Off. Use `useOwnLocation`, which handles a Child without control, an ended pause and ended shares.
- Turning location on goes through `TurnOnDialog`, so the member reads who will see them first; only Undo puts back what was without it (commit 405b97b7d). The dialog snapshots `ownLocation` when it opens, so names don't change while read.
- Some changes send no live event: an ended pause or share, and the member's own positions. Their own dot moves only when the members are read again; timers and polling cover the rest: `useNow`, `untilNextPauseEnds` and `CONNECTIONS_TOLD_INTERVAL_MS`. Long waits are capped at `MAX_TIMER_MS`.
- Events carry ids only, and one change touches several queries: `placeQueries` also refetches members and reminders, for example. A new query that shows places or states must join these lists in `location-surface.tsx`.
- Every query key must start with `locationQueryKey`, because the live-updates provider refetches by module key when the module or the member's permission changes.
- Only `MapPage` tells the server whom it shows (`useWatching`), which keeps their phones live. Its requests are chained so an older list never lands after a newer one.
- The server builds links to these paths (`domain/places.ts`, `domain/reminders.ts` and `adapters/notifications/` in `apps/server/src/modules/location`). Renaming a route breaks stored notifications and links.
- `reminders/$reminderId` is a child route with no component: `RemindersPage` reads the id with `useParams({ strict: false })`, so the list stays mounted under the open reminder.
- `useChangeLocationSettings` fills the part left out from the cache and runs saves one at a time (`scope`), because the PUT takes history days and hosted map together.
- `useSetLocationPlaceAlerts` replaces the whole list, so change alerts through `save`, which queues saves and drops deleted places. The server refuses a list that names one.

## Docs

- [Location spec](../../../../../docs/location/spec.md#who-sees-whom): who sees whom, features, notifications.
- [Decision 0012](../../../../../docs/location/decisions/0012-one-location-switch.md): the one switch, On, Paused or Off.
- [Places](../../../../../docs/location/places.md) and [Reminders](../../../../../docs/location/reminders.md): their rules.
- [API](../../../../../docs/location/api.md#live-update-events): routes, events, watching and "Locate now".
- [Maps](../../../../../docs/location/maps.md#map-libraries): the map file, hosted maps, libraries, attribution.
