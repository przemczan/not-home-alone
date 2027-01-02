# Location in the mobile app: module map

The Location module of the mobile app: its screens and map, and this phone's sending of its own position.
The rest of the feature is in `apps/mobile/shared/src/androidMain/kotlin/com/nothomealone/location` (service, receivers, sources, setup), `apps/mobile/shared/src/iosMain/kotlin/com/nothomealone/location` (Core Location, wake-ups, setup),
`apps/mobile/shared/src/phoneMain/kotlin/com/nothomealone/location` (MapLibre map), `apps/mobile/shared/src/jvmMain/kotlin/com/nothomealone/location` (test stand-ins),
`apps/mobile/androidApp/src/play/kotlin/com/nothomealone/location` (fused provider, activity transitions, Google Maps), `apps/mobile/androidApp/src/debug/kotlin/com/nothomealone/measuring` (the debug log), tests in `commonTest`, `jvmTest` and `androidHostTest` under `apps/mobile/shared/src`, and `apps/mobile/iosApp/UITests`.

## Owns

- The shell entry, DI and routes: `LocationModuleEntry`, `locationModule`, `locationGraph`.
- Sending: `SharingSession` (one run), `LocationSharingStarter` (when a run starts and stops), `ServerSharingCheck`, `ModeSwitcher`, `PositionUploader`, `LocationQueueDao` and `LocationTuning`. The wiring is in `locationPhoneModule`.
- The map as each platform draws it: `FamilyMap` and `FamilyMapRenderer`.
- Permission steps and turning on: `PhoneSetup`, `LocationSetupViewModel`, `TurnOnViewModel`.
- Screens and repositories for the map, history, places, reminders, check-ins, sharing and integrations.

## Talks to

- **Server**: `ApiLocationRepository`, `ApiRemindersRepository`, `ApiConnectionsChoiceRepository` and `ApiLocationPhoneApi` through the generated client.
- **Shell and other modules**: `LocationModuleEntry` gives `todaySection`, `todayAdding`, `placePicker`, `itemAction`, `memberMap` and `childSettings`. Live events map to `LocationQueries` keys in its `invalidations`.
- **App root**: `App.kt` runs `LocationSharingStarter`; `SignedInShell.kt` holds `StepsOnFirstOpenSlot`.
- **Platform**: the ports in `PhonePorts.kt`, `LocationSource` and `PhoneSetup`, bound in each `platformModule`. Android's `flavorModule` then replaces some, and the debug build's `buildTypeModule` replaces `LocationJournal`.
- **Notifications**: `LocateNow` is the `PushActionHandler` for the "locate now" push.
- **Android manifest** (`apps/mobile/androidApp`): `LocationService`, `LocationBootReceiver`, `PauseEndReceiver` and the permissions.
- **iOS app**: `startApp` calls `SharingAfterWakeUps.follow`; `apps/mobile/iosApp/Configuration/Info.plist` has the usage texts and the `location` background mode.

## Traps

- `LocationSharingStarter` is not running in every process that shares, because only the `App` composable runs it. Boot, pause-end and iOS wake-ups go through `SharingStartReceiver` or `SharingResumption`, so a rule about sending belongs in `SharingCheck` or `SharingSession`.
- A new field on a queued position must join `fieldsAddedLater` in `PositionUploader.kt`, newest first, because an older server answers 422 and `SharingSession` then drops the whole batch. It also needs an `AppDatabase` version and migration.
- A write that changes what the phone sends for must reach `LocationSharingStarter`, or the phone keeps sending for the old use until its next check. `locationModule` passes `privateUseChanged` to the repositories, and sharing changes call `switchedOn`, `turnedOn` or `switchedOff`.
- A change made on another device reaches `LocationSharingStarter` as `OWN_LOCATION_CHANGED` only while the app is open and some tab's last back stack holds Today or a Location screen, because the socket subscribes to those modules' events alone (`TrackModulesOnBackStack`). Otherwise the next return to the foreground checks.
- In `SharingSession.deliver`, `switcher.onFixes` must stay last, because a mode change cancels (`collectLatest` in `takeFixes`) the very collection that delivered the fixes.
- `switchedOff` clears the queue only once the service stopped, or after `STOP_WAIT`, because a fix taken meanwhile would stay in it. Why the queue is cleared at all is in [own reminders](../../../../../../../../../docs/location/android.md#own-reminders).
- `ownSharingStatus` in `SharingStatus.kt` is the phone's copy of the server's `ownSharingState` (`who-sees-whom.ts`). A change to who sees whom there must be made here too, or the service starts or stops wrongly.
- Android's `LocationService` must call `startForeground` inside `onStartCommand`, as Android asks, so the first notification can't wait for the server. Hence "Using your location" first, and `turnedOn(phoneSends = false)` starts no service just to find out.
- Only `LocationSetupViewModel` calls `PhoneSetup.requestLocation`, and its screen shows the disclosure first. On Android, a new path that asks without it breaks Google Play's rule, which got 0.8.0 rejected (commit 0dd6d974e).
- The `play` only code (anything using Play services) goes in `apps/mobile/androidApp/src/play`, because `checkFdroidClasspath` fails otherwise. A new binding there also needs one in `fdroid` or the Android `platformModule`, and the fused source falls back to `LocationManagerSource` without Play services.
- iOS treats a `ModeRequest` with `maxDelay` above zero as a resting phone (`IosLocationSource.updates`), so tuning `LocationTuning.still.maxDelay` to zero turns resting off. `batches` is true there because the session's still-mode timer doesn't run while iOS suspends the app.
- On iOS, work after a wake-up needs `BackgroundTime.ask`, or the app is suspended mid-send. `IosBatteryLevel` and `IosPhoneLocationMonitor` are `createdAtStart`, as they must be made on the main thread.
- A new own layer on the MapLibre map must have an id starting with `OWN_LAYERS` (`nha-`), because `showsTiles` counts every other layer as map tiles and a blank map would then pass as loaded. Tile failures are read from the engine's log line (`TILE_FAILED`).
- Google Maps draws a `MarkerComposable` once as a picture, redrawn only when its keys change. State that `MapMarkerPin` or `MapPlaceLabel` reads must be in those keys (`GoogleFamilyMap`), and animations stand still there.
- Both map libraries can end a camera move as a `CancellationException` while the effect still runs. Until `Framing.framed`, call `ensureActive` and frame again, or the camera stays at 0,0; after that, rethrow it.
- Pass what covers the map as `FamilyMap`'s `contentPadding`, not the map library's own insets or padding, which move the map as a panel changes (`MapMargins`, `MapLibreFamilyMap`).
- The UI tests in `jvmTest` draw stand-in maps, and the desktop has fake location ports, so green `jvmTest` proves nothing about either real renderer or source. `MapJourney.swift` in the iOS UI tests draws the real MapLibre map. `mobile:check` only compiles the iOS code on Linux.

## Docs

- [Spec](../../../../../../../../../docs/location/spec.md#on-the-phone): the screens; the rules are in the rest of the page.
- [Android](../../../../../../../../../docs/location/android.md): the service, modes, permission steps, queue, "locate now", and what differs with an older server.
- [One switch](../../../../../../../../../docs/location/decisions/0012-one-location-switch.md): On, Paused and Off, and what older apps still do.
- [iOS sharing](../../../../../../../../../docs/mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md): wake-ups, resting and limits.
- [iOS map](../../../../../../../../../docs/mobile-app/decisions/0041-family-map-on-ios.md): MapLibre on the iPhone.
- [Maps](../../../../../../../../../docs/location/maps.md): map sources, libraries and attribution.
- [Places](../../../../../../../../../docs/location/places.md) and [Reminders](../../../../../../../../../docs/location/reminders.md): their product rules.
- [Measuring](../../../../../../../../../docs/location/measuring.md): the debug log and testing on real phones.
- [UI guidelines](../../../../../../../../../docs/mobile-app/ui-guidelines.md): read before changing a screen.
