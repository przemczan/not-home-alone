# Location on the server: module map

The server's Location module: who sees whom, positions and history, places and alerts, own reminders, what connections are told, and the family's map.

## Owns

- The wiring of every service, notification type, hourly chore and member hook: `createLocationModule` in `location.module.ts`.
- The switch and sharing rules, pure in `domain/who-sees-whom.ts`; `FamilySharing` keeps sharing periods and viewers' events in step.
- The phone's uploads and reports (`UploadPositions`, `SetPhoneState`), and `LocationSettling`, which tidies after every change.
- Three separate sets of positions: shared (`location_positions`, `location_latest`), own reminders (`OwnTrack`), connections (`ConnectionTrack`).
- The map file in `<data>/maps/`: download and extract (`MapDownloads`, `wireMapFile`), tiles (`PmtilesMapTiles`), place names (`TileNearNames`), address index (`MapFileAddressIndex`).
- Hosted maps (`LocationSettings`) and hosted address search (`MapTilerAddressSearch`, `StadiaAddressSearch`).
- Test helpers: `locationFamily` in `adapters/http/location-routes.fixtures.ts`, and `FakeMapSources`, which keeps tests off the network.

## Talks to

- **Module platform**: `src/modules.ts` lists `locationModule`; the module gets `ModulePlatform` and returns `routes`, `hourlyChores`, `backgroundWork`, `memberRemoved`, `permissionChanged` and more. Routes come from `@nothomealone/contracts`.
- **Accounts**: members and permissions through `platform.members`, app sessions through `platform.appSessions`. The schema names the `members` table only for foreign keys.
- **Live updates**: `LiveLocationChanges` implements `LocationChanges` over `platform.liveEvents`.
- **Webhooks and connections**: the `connectionPlaces` slot answers `mayKnowOf`, `placesFor` and `connectionMayKnow`; `platform.connections` says whether anything asks.
- **Notifications and push**: `PlatformLocationNotifications`, `PlatformLocationOffReminders` (the platform's reminder timer), `PlatformLocatePush` (`platform.appPush`), `platform.adminAlerts`.
- **Chat**: a check-in posts through `platform.familyPosts` (`PlatformCheckInChat`).
- **Calendar and other modules**: places are offered as `linkTarget` and `search`; reminders resolve other modules' links with `platform.links` (`PlatformLinkedItems`).
- **Server shell**: the `map-area` admin command uses `wireMapFile` from `index.ts`; the CSP takes `contentSecurityOrigins`; backups leave `<data>/maps/` out.

## Traps

- A change to the switch, choices, reminders or permissions must call `LocationSettling` (`settleMember` or `settleFamily`), or a private track keeps positions nothing allows any more until the hourly settling. See `ChangeLocationSharing`.
- `LocationSettling` also sets the `child-location-off` reminder, or Parents never hear of a phone that stays silent after a Parent takes control back. Keep it from cancelling (`LocationOffWatch.settle`): a reminder due now may not be sent yet.
- A sharing change must go through `FamilySharing.change` or `reconcile`, because history, late uploads and reminders about others read the stored sharing periods, not the settings.
- `UploadPositions` sorts each position by when it was taken, not by the state at upload. One taken only for reminders or connections must never reach history, latest or alerts, or a family member learns of it.
- An insert that makes a member's `location_sharing` row for anything but the switch must set `stopped: true`: the column defaults to false, which would turn a new member On. See `SqlitePhoneStateRepository` and `SqliteConnectionsChoiceRepository`.
- Publish arrive and leave events inside the change's transaction: webhooks record them there and `RecordedLiveEvents` throws otherwise. In `UploadPositions`, `reminderCame` stays last, so a failure rolls back the reminders marked used.
- A new table needs a delete in `deleteLocationData`, one in `deleteRemovedMembersLocation` too if it holds a member's data, and an entry in the hand-written list in `location-data.test.ts`. Member ids in JSON lists are removed in code, not by a query.
- `switchUpgrade.upgrade()` must run before anything reads the switch. Hourly chores start before background work, so the "location settling" chore does nothing until `hasStarted`.
- The platform's who-is-home routes call `placesFor` also while Location is off, so `PlacesForConnections.execute` checks `isOn` itself and answers `unknown`.
- Old names are still live: `connectionsMayKnowWhenHome` is "connections may know", `CONNECTIONS_NEWS` keeps the type name members' settings are stored by, and `isHome` stays unread so a rolled-back server starts.
- `ownLocationChanged` also sends `remindersChanged`, because app 0.13.0 knows only that event. Older apps also still call routes of their own, such as the one `OwnLocationForReminders` answers.
- `arrived` and `left` check only that the place exists at delivery, on purpose: a later pause doesn't take back what was shared. `child-location-off` is the one that rechecks sharing (`stillOff`).
- The hosted map's CSP origins are cached: a write to the setting outside `LocationSettings.change` needs `forgetHostedMap`, as in `deleteData`.
- The `map-area` command runs in its own process with no `reload`: the server serves the new file within a second, but sends no `mapChanged`, and builds the address index only at the next search or start.
- In `<data>/maps/`, `MapFileStore.sweep` deletes `.part` files and any `.pmtiles` or `.names.sqlite` that `map.json` doesn't name. It runs only under the download lock, which the admin command shares.
- Tiles are served gzipped as stored, so `PmtilesMapTiles` does its own lookup instead of the `pmtiles` reader, which decompresses. Don't add compression on the tile route.
- `domain/country-boxes.ts` is generated: run `pnpm location:country-boxes`, don't edit it.

## Docs

- [Location spec](../../../../../docs/location/spec.md#who-sees-whom): who sees whom, and [the one switch](../../../../../docs/location/spec.md#one-switch-for-every-use).
- [Data](../../../../../docs/location/data.md): tables, retention, removed members, [the switch upgrade](../../../../../docs/location/data.md#with-one-location-switch).
- [API](../../../../../docs/location/api.md): routes, [live-update events](../../../../../docs/location/api.md#live-update-events), watching, "locate now".
- [Maps](../../../../../docs/location/maps.md): [the map file](../../../../../docs/location/maps.md#the-map-file), hosted maps, place names.
- [Places](../../../../../docs/location/places.md) and [Reminders](../../../../../docs/location/reminders.md): alerts, address search, when a reminder comes or can't.
- [Places for connections](../../../../../docs/integrations/decisions/0008-places-for-connections.md): what integrations are told, and when the phone sends for them.
