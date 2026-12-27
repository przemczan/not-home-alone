# 0037: The family map on iOS

The iPhone app draws the family's map with the same MapLibre Compose code as
Android, from the family's own server. There is no Google Maps on iOS.

- **Status:** agreed, 2026-12-27, in [Family map on iOS](/tasks/3d305d68-6d8f-4dcf-b2e0-88066a06924a).

## Context

[0033](0033-ios-app.md) left a plain stand-in for the map. Android's map is
MapLibre Compose in both builds, with Google Maps only in `play`
([maps](../../location/maps.md#map-libraries),
[location 0005](../../location/decisions/0005-maps-and-place-names.md)).

## Decision

- **One map for both phones.** `MapLibreFamilyMap` is in `phoneMain`, a source
  set Android and iOS share. The JVM target, which runs the tests, keeps the
  plain map.
- **No Google Maps.** A family whose admin chose it sees the map file or the
  hosted map, as in the `fdroid` build.
- **The member's session** goes in the `Authorization` header of each request to
  the family's server, and never to a hosted provider. Sign-out ends it.
- **A place opens in Apple Maps**, by a `maps.apple.com` link.

## The proof

`MapJourney` in the app's UI tests runs after the files, against the server
`ios-family-server.ts` starts. That server has a small made-up map, two places,
and a member who shares their way between them and checks in. The journey:

- opens the map while the server fails at every tile, reads that it didn't load,
  and tries again;
- opens a member, their history, and a place, and opens that place in Apple Maps;
- finds the member's check-in in chat, and opens the phone's own check-in;
- draws the map in the dark theme.

The test then checks that each tile request had the session's token, and that
none came after signing out. What the map looks like is only in the run's
screenshots.

The journey needs a Mac, so it first runs when this change reaches the
Initiative's branch. Until a run passes, the map is only known to compile.

## Known limits

- **Sending a check-in** needs this phone's position, which comes with
  [Sharing this phone's location](/tasks/5b38601f-b716-45b2-b5c4-507a2e51170a).
- **A map that can't be drawn** is partly told from a line in MapLibre's log, as
  the library has no event for a failed tile. The engine for iOS has the same
  words as Android's; the journey's first part fails if an update changes them.
- **The tiles the phone keeps** stay after sign-out, as on Android. They are in
  the app's caches folder, which iOS leaves out of its backups.
