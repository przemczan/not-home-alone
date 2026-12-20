# 0003: A location service per flavor, adaptive modes and a permission flow in steps

The Android app takes positions through one `LocationSource` interface: the
fused provider in `play`, the platform `LocationManager` in `fdroid`. A
`location` foreground service runs while the member shares, and switches
between still, moving and live modes. Permissions are asked for in steps,
and the app shows plainly what is missing.

- **Status:** agreed, 2026-12-19, in [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). The user chose the direct battery dialog in the Play build; the rest is settled from the research.

## Context

- Without a foreground service an app in the background gets a location only
  a few times an hour, and AOSP holds it to at least 30 minutes; phone makers
  kill background work on top of that
  ([Android research](../research/android-background-location.md#the-location-foreground-service),
  [phone makers](../research/android-background-location.md#phone-makers-battery-savers)).
- The F-Droid build contains no Google libraries, and Google code sits only in
  `androidApp/src/play/`, behind an interface bound per flavor through Koin
  ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
- The app supports Android 8.0 (API 26) and newer
  ([mobile-app 0008](../../mobile-app/decisions/0008-minimum-android-version.md)).
  Background location is its own permission from Android 10, granted only in
  Settings from Android 11
  ([permissions](../research/android-background-location.md#precise-approximate-and-background)).
- A member with edit on Location shares; a member with view only looks at the
  map ([0001](0001-family-map-and-who-shares.md#decision)). A Child without
  control can't pause in the app
  ([0002](0002-child-control-and-consent.md#decision)).
- The research found no battery measurement of any sharing app, so every
  interval below is a starting value
  ([update intervals](../research/android-background-location.md#update-intervals-and-battery)).

## Decision

**One interface, two implementations.**

- `LocationSource` lives in `shared`'s common code: request updates for a
  mode, a single fresh fix, and stop. Each fix carries latitude, longitude,
  accuracy in metres and the time it was taken.
- `play` binds a fused-provider implementation
  (`play-services-location`), in `androidApp/src/play/` only.
- `fdroid` binds a `LocationManager` implementation through
  `LocationManagerCompat`:
  - the `fused` provider when the phone has it (API 31 and newer);
  - otherwise `gps`, with `network` where the phone has it, and `passive`
    alongside;
  - an explicit `LocationListener` below API 31, as OwnTracks' `oss` client
    does
    ([OwnTracks](../research/android-background-location.md#owntracks-android-epl-10)).
- The `mobile:check` dependency check of mobile-app 0011 keeps
  `play-services-location` out of `fdroid`.

**A `location` foreground service while sharing is on.**

- **Starts:** when the member switches sharing on (or a Child without control
  first opens the app with sharing set), on `BOOT_COMPLETED` and on
  `MY_PACKAGE_REPLACED`. The last two need background permission.
- **Stops:** when the member pauses or stops, signs out, loses edit on
  Location, or the module is switched off. The app learns the last two from
  the server's answer to an upload or from a permissions-changed event.
- **Its notification** says that the member is sharing and with whom, in a
  low-importance channel. Android 17's location indicator shows sharing as
  well.
- **Uploads run inside this service**
  ([0004](0004-sending-and-offline-queue.md)), not in a `dataSync` one,
  which has a 6-hour daily limit.
- **Not on a shared device:** sharing can't be switched on in a session
  signed in as a shared device
  ([accounts 0007](../../accounts-and-access/decisions/0007-shared-devices.md)),
  as push is refused there
  ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md)).

**Three modes, with starting values to measure on real phones.**

| Mode | Accuracy | Interval | Batching | Until |
| --- | --- | --- | --- | --- |
| **Still** | Balanced | 15 minutes | Fixes delivered up to 60 minutes late | Significant motion, or (in `play`) an activity transition to walking or driving |
| **Moving** | High | 60 seconds, at least 50 m apart | None | Positions stay within 100 m for 5 minutes, or (in `play`) a transition to still |
| **Live** | High | 10 seconds | None | 5 minutes after the last "locate now" or the last upload answer that says someone is watching ([0007](0007-live-position-and-locate-now.md)), then back to the mode before |

- **Detecting movement:** the `TYPE_SIGNIFICANT_MOTION` sensor in both builds.
  A phone without it stays on time-based fixes. In `play`, activity
  transitions are used only when the member granted "Physical activity".
- **`fdroid` below API 31** has no batching, so still mode asks for one fix
  every 15 minutes from a timer in the service.
- **High accuracy in moving mode** in both builds, since balanced accuracy
  stopped using GNSS on Android 16 QPR1
  ([LocationManager](../research/android-background-location.md#platform-locationmanager-fdroid)).
- **Approximate only:** if the member granted only approximate location, the
  app shares what it gets; the stored accuracy shows it, and the app says
  "Approximate location only".
- **The numbers change after measuring.** Measuring battery use per mode on a
  few real phones (Pixel, Samsung, Xiaomi) comes after the feature is live
  ([For the build](#for-the-build)). The values here may change then without
  a new ADR.

**Places are checked on the server** from the positions sent, the same in
both builds, if the first version has places
([places without Play services](../research/android-background-location.md#places-without-play-services)).
The phone runs no geofencing.

**Permissions in steps, each explained first.**

1. **Location**, when the member switches sharing on: fine and coarse in one
   request.
2. **Background**, on Android 10 and newer: a screen of our own with Play's
   required words, naming the setting by
   `getBackgroundPermissionOptionLabel()`, then Settings. The member may
   decline. Android 8 and 9 have no such step.
3. **Battery optimisation off:** the direct
   `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` dialog in both builds. In
   `play` this rests on Play's "Safety app" acceptable use. If Play's review
   refuses it, `play` falls back to opening the battery settings list.
4. **Unused-app restrictions off**, on Android 12 and newer, through
   `createManageUnusedAppRestrictionsIntent()`.
5. **A checklist per phone maker** for Xiaomi, Samsung, Huawei, OnePlus, Oppo,
   realme and Vivo, with a link to the right settings screen where one exists.
6. **"Physical activity"**, in `play` only, optional.

- **A member who declines background** still shares while a service started
  in the app runs. Sharing doesn't come back after a reboot or a kill, and
  "locate now" needs a tap ([0007](0007-live-position-and-locate-now.md)).
- **What is missing shows in the app,** never silently: background permission,
  battery optimisation, location switched off, and Battery Saver limiting
  location (`PowerManager.getLocationPowerSaverMode()`), shown as "Sharing may
  stop".

## Reasons

- A foreground service is the only way to share reliably in the background on
  every Android version; Google names "location sharing" as its use.
- One interface keeps the service, the modes and the queue the same in both
  builds; only the source differs, and Google code stays in `play`.
- Adaptive modes save the battery while the phone is still, and keep moving
  positions fresh enough for places and for the map.
- The direct battery dialog removes the most common reason sharing stops;
  Play lists apps that "keep their users and their families safe" among its
  acceptable uses.
- Checking places on the server works in both builds; the platform's
  proximity alerts are checked only every 30 minutes or more.

## Alternatives rejected

- **No foreground service, WorkManager jobs only:** a few fixes an hour at
  best, and none on many phone makers' builds.
- **The fused provider in both builds:** it is Play services, which the
  F-Droid build can't contain.
- **A fixed interval:** either drains the battery while still or leaves
  moving positions stale.
- **Geofencing on the phone:** Play's `GeofencingClient` exists only in
  `play`; the platform's proximity alerts are too slow.
- **Opening only the battery settings list in `play`, as OwnTracks does:** the
  user chose the direct dialog, with the list as the fallback.

## For the build

- Measure battery use and fix quality per mode on real phones, and tune the
  values above. **Moved out of the build**, to after the feature is live, in
  [Location on Android: measure battery and fix quality on real phones, and tune](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04);
  until then the modes table holds the starting values, not yet measured.
- Prepare the Play submission as a Task of its own: the background location
  declaration ("share your location with your family"), the `location`
  service type declaration, the fine location declaration from 2027-01-27,
  the disclosure screen, the video, the privacy policy, and a check of the
  monitoring-app rules against [0001](0001-family-map-and-who-shares.md)
  ([Play policy](../research/android-background-location.md#google-plays-background-location-policy)).
