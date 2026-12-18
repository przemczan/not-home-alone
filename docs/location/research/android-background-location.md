# Android background location: notes

How the Android app can share where a member is while it runs in the
background, reliably and without draining the battery, in both the `play` and
the `fdroid` build. Covers permissions, Google Play's policy, the location
providers, places, Doze, Battery Saver and phone makers' battery savers,
update intervals, how OwnTracks and Traccar do it, and sending offline and on
request. Ends with a recommended approach for the
[technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). Checked
2026-12-18.

## How this was gathered

- Sources: developer.android.com, Google Play Console Help, Firebase docs,
  AOSP's location service code, dontkillmyapp.com, the UnifiedPush spec, and
  the source code of OwnTracks, Traccar and ntfy, each pinned to the commit
  read. Every fact carries its link; the links are listed under
  [Sources](#sources).
- **Unverified** marks what rests on memory, a secondary source or our own
  inference.
- The app's frame: `minSdk` 26, `targetSdk` 37
  ([mobile-app 0008](../../mobile-app/decisions/0008-minimum-android-version.md));
  Google code only in `androidApp/src/play/`
  ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md));
  push by UnifiedPush in both builds, with the embedded FCM distributor in
  `play` ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md)).

## Permissions

### Precise, approximate and background

- **Ask for both fine and coarse location in one request.** Since Android 12
  the dialog offers Precise or Approximate. Approximate grants only coarse,
  and asking for fine alone may be ignored ([runtime][perm-runtime]).
- **Precise is about 50 m, approximate about 3 km².** Background access is
  only as precise as the foreground grant ([permissions][perm]).
  - Android 17 sizes the approximate cell by population density instead of a
    fixed 2 km grid ([Android 17 location blog][a17-blog]).
- **Background is a separate permission, `ACCESS_BACKGROUND_LOCATION`, since
  Android 10.** On Android 8 and 9 the foreground grant covers the background
  too ([background][perm-bg]).
- **On Android 11 and later the request is in two steps:**
  - The dialog has no "Allow all the time" button. The member picks it on the
    app's location page in Settings ([Android 11][a11-loc]).
  - If foreground and background are asked for in one request, the system
    ignores it and grants neither ([runtime][perm-runtime]).
- **Google's recommended flow** ([runtime][perm-runtime], [background][perm-bg]):
  1. Ask for location in context, when the member switches sharing on.
  2. Ask for background separately and later, after an explanation screen of
     our own. That screen:
     - names the setting by `getBackgroundPermissionOptionLabel()`, which is
       localised;
     - lets the member decline and keep using the app.
- **Google names our case.** The permissions page gives "a family location
  sharing app" as an example of real background use ([permissions][perm]).
- **The system reminds the member.** Some time after the first background
  access, a notification says the app has "all the time" access
  ([permissions][perm]).
- **"Only this time"** lasts while the app is visible, plus a running
  foreground service started then. Revoking the permission kills the process
  ([requesting][perm-request]).

### Android 17

- **A location indicator** shows whenever an app that isn't part of the
  system reads location. Continuous sharing is therefore always visible on
  the phone ([Android 17 location blog][a17-blog]).
- **The location button** is a Jetpack component for one-time precise
  access; it falls back to the dialog on Android 16 and older. Apps
  targeting 37 that need location only per session must use it
  ([permissions][perm], [Play location policy][play-loc-policy]). It doesn't
  fit continuous sharing, but would fit a one-off "share my location now".
- **Local network permission:** apps targeting 37 need
  `ACCESS_LOCAL_NETWORK` to reach hosts on the local network
  ([Android 17 changes][a17-changes]). This touches the whole app, not only
  location: a family server reached by a LAN address. Whether a Tailscale
  address counts as local is **unverified**.

### Unused apps

- **Hibernation:** on Android 12 and later, an app unused for a few months
  ([hibernation][hibernation]):
  - loses its runtime permissions;
  - runs no jobs or alarms;
  - gets no FCM messages.
- Scheduled jobs and alarms don't count as use. Permissions don't come back
  when the app is used again.
- Google lists "family safety by periodically reporting the location of
  family members" as a reason to ask for an exemption. The app checks
  `getUnusedAppRestrictionsStatus()` and opens
  `createManageUnusedAppRestrictionsIntent()`.
- Whether a running foreground service counts as use is **unverified**.

## The `location` foreground service

- **What it needs** ([service types][fgs-types]):
  - `android:foregroundServiceType="location"`;
  - the `FOREGROUND_SERVICE_LOCATION` permission (target 34+);
  - location switched on and coarse or fine granted.
- **Its stated uses** are "navigation and location sharing".
- **Background starts on Android 12 and later**
  ([background start][fgs-bg-start]):
  - Starting any foreground service from the background throws
    `ForegroundServiceStartNotAllowedException`, unless an exemption applies.
  - The exemptions include:
    - a high-priority FCM message;
    - the member tapping a notification or widget;
    - geofence and activity-transition events;
    - `BOOT_COMPLETED` and `MY_PACKAGE_REPLACED`;
    - an exact alarm for a user-requested action;
    - **the member having turned off battery optimisation for the app**.
- **The location rule on top of that:** a `location` service can't be created
  from the background without `ACCESS_BACKGROUND_LOCATION`
  ([service types][fgs-types], [background start][fgs-bg-start]).
  - Android 14 throws `SecurityException` at once; older versions started it
    with no location.
  - `checkSelfPermission` still says granted, so the app can't detect this in
    advance.
  - A few starts still get location with only the foreground grant: by a
    system component, by the member tapping a notification or widget, or by
    a `PendingIntent` from another app that is visible
    ([background start][fgs-bg-start]).
- **A service started while the app is visible keeps location** when the
  member leaves the app or turns the screen off, with only the foreground
  grant ([permissions][perm]). Background permission is what lets the app
  start it again by itself: after a reboot, after the system killed it, or
  from a push.
- **Android 15** bars some types from being started on boot: `dataSync`,
  `camera`, `mediaPlayback`, `phoneCall`, `mediaProjection` and `microphone`.
  **`location` is not among them** ([Android 15][a15]).
- **No time limit:** the 6-hour daily limit applies to `dataSync` and
  `mediaProcessing`, not `location` ([timeout][fgs-timeout]). Uploads should
  therefore run inside the location service, not in a `dataSync` one.
- **Android 13 lets the member stop any app** from the foreground services
  list in the notification shade ([task manager][fgs-manager]).
  - The app gets no callback; the next start sees `REASON_USER_REQUESTED` in
    `ApplicationExitInfo`.
  - Alarms and jobs scheduled earlier still fire.
- **Android 16:** job runtime quotas now apply while the app runs a
  foreground service and in the active bucket, which WorkManager feels
  ([Android 16][a16]).
- **Android 17:** no change to location services was found
  ([Android 17 changes][a17-changes]).
- **Without a foreground service, the app gets only a few fixes an hour.**
  Since Android 8, an app in the background gets a location "only a few times
  each hour", whatever it asks for ([background limits][bg-limits]).
  - AOSP's platform service holds an app in the background to an interval of
    at least **30 minutes** by default.
  - An app with a running foreground service counts as foreground there
    ([AOSP LocationProviderManager][aosp-lpm], [AOSP settings][aosp-settings]).

## Google Play's background location policy

- **What submitting needs** ([background location][play-bg]):
  - **Permissions declaration:** App content › Sensitive app permissions ›
    Location permissions.
  - **Video:** 30 seconds or less, on YouTube or Drive. It shows the
    in-app disclosure, the system prompt, and the feature working from the
    background.
  - **Prominent in-app disclosure:** shown in normal use before the system
    prompt, and not only in the privacy policy.
    - It must use the word "location" and one of "background", "when the app
      is closed", "always in use" or "when the app is not in use".
    - It lists every feature that uses background location.
    - Google's pattern: "[This app] collects location data to enable
      [feature] … even when the app is closed or not in use."
  - **Privacy policy:** in the app and on the store listing, as a live page
    that mentions location.
  - **Store listing:** says the app uses location in the background.
- **One feature per declaration.** "Tell us about one location-based feature
  only": naming several gets the app rejected. Approval then covers the app.
- **Our use is acceptable.** "Physical safety, perceived safety" count as
  significant user benefit, and the page's own good example is a family
  app's child-safety geofencing ([background location][play-bg]).
- **Review takes time:** an update that adds the permission can wait "up to
  several weeks" in review, and the release waits with it
  ([review times][play-review]).
- **Service type declaration (Android 14+)** ([FGS declaration][play-fgs]):
  - Each foreground service type is declared on the App content page, with a
    description, the impact if it is delayed, and a video.
  - `location` matches "User-initiated location sharing (e.g. Find My
    Friend feature)".
- **Coming in 2027** ([Play location policy][play-loc-policy],
  [policy preview][play-preview]):
  - **From 2027-01-27,** apps targeting 37:
    - must use the location button for one-time or infrequent requests;
    - must declare why they need `ACCESS_FINE_LOCATION`, rather than coarse
      location or the button.
  - **From 2027-08-25,** `ACCESS_LOCAL_NETWORK` needs a declaration too.
- **Monitoring apps** ([stalkerware][play-stalker],
  [monitoring tools][play-monitoring]):
  - Play allows them only for parents monitoring children, or for
    enterprises.
  - They need a persistent notification while running, a distinct icon, a
    statement in the listing, and the
    `isMonitoringTool=child_monitoring` meta-data.
  - They must not track another adult, "even with their knowledge and
    permission".
  - Mutual, consented sharing like Life360's seems to be treated as location
    sharing, not monitoring (**unverified**). A Parent seeing a Child without
    sharing back may fall under the monitoring rules. The
    [sharing decision](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6) should
    weigh this, and Play's policy should be checked before submitting.
- **Not directed at children:** Play's location policy says not to request
  location in apps directed at children ([background location][play-bg]).
  The app is for the family, installed on a child's phone, and must not be
  listed as designed for children.
- **F-Droid has none of this.** The `fdroid` build needs no declaration; the
  code is the same.

## Location providers

### Fused location provider (`play`)

- **Library:** `com.google.android.gms:play-services-location` 21.4.0 is the
  newest ([Google Maven][gms-loc-maven]).
- **What it does:** it fuses GPS, Wi-Fi, cell and motion sensors, and Google
  recommends it wherever Play services exist ([background limits][bg-limits]).
- **Priorities** ([Priority][gms-priority]):
  - `HIGH_ACCURACY`: GPS, and "may cause significant battery drain";
  - `BALANCED_POWER_ACCURACY`: Wi-Fi and cell, GPS rarely;
  - `LOW_POWER`: about city level;
  - `PASSIVE`: no extra power, only fixes other apps asked for.

  Their values match the platform's `QUALITY_*` constants
  ([battery][loc-battery]).
- **`LocationRequest.Builder`** ([builder][gms-request]):
  - `setIntervalMillis`, `setMinUpdateIntervalMillis`,
    `setMinUpdateDistanceMeters`, `setDurationMillis`;
  - `setMaxUpdateDelayMillis` for batching: at two or more times the interval,
    fixes may come in batches;
  - `getCurrentLocation` for a single fix.

### Platform `LocationManager` (`fdroid`)

- **Providers** ([LocationManager][lm]):
  - `gps`: satellites only.
  - `network`: Wi-Fi and cell, present only if the phone has a network
    location provider.
  - `passive`: always present.
  - `fused`: API 31, "if present".
- **What backs `network`:**
  - On a stock phone it is usually Google's location service
    (**unverified**).
  - On a de-Googled phone it may be missing, or come from microG's UnifiedNlp
    ([microG][microg]). Which backend microG uses since Mozilla Location
    Service closed is **unverified**.
- **AndroidX covers the API gaps:**
  - `LocationManagerCompat` and `LocationRequestCompat` in `androidx.core`
    (1.20.0) give quality levels, minimum distance and a single-fix
    `getCurrentLocation` back to API 26 ([LocationRequestCompat][lrc],
    [androidx.core maven][androidx-core-maven]).
  - Batching (`setMaxUpdateDelayMillis`) and `requestFlush` exist on the
    platform only from API 31 ([platform LocationRequest.Builder][lm-request]).
- **Single fixes are cached:** the platform's `getCurrentLocation` first
  accepts a fix up to 30 seconds old ([AOSP LocationProviderManager][aosp-lpm]).
- **GPS alone is slow and costly.** A cold first fix can take 30 seconds or
  more, longer indoors (**unverified**). Indoors, a phone with no `network`
  provider may get no fix at all.
- **No free library covers both providers.** OwnTracks and Traccar each write
  their own interface (see [below](#how-owntracks-and-traccar-client-do-it)).
- **Android 16 QPR1:** OwnTracks found that balanced accuracy stopped using
  GNSS on Android 16 QPR1. It now uses GNSS in its default mode there
  ([OwnTracks BackgroundService][ot-bg], [issue 2155][ot-2155]).

## Places without Play services

- **Play's `GeofencingClient`** ([geofencing][geofencing]):
  - up to 100 geofences per app;
  - enter, exit and dwell events, with a recommended radius of at least 100 m;
  - responds within about 2 minutes, at much lower power than polling
    ([battery][loc-battery]);
  - may never fire with Wi-Fi off.
- **The platform's `addProximityAlert`** is not deprecated, but works poorly
  for us ([LocationManager][lm], [AOSP GeofenceManager][aosp-geofence]):
  - AOSP checks it at an interval of at least 30 minutes by default, longer
    when far from the fence, up to 2 hours;
  - a short pass through the area may fire nothing.

  That is too slow for arrive and leave alerts.
- **OwnTracks' F-Droid build checks on the phone.** It binds a no-op
  geofencing client and checks every region on each location update
  ([OwnTracks geofencing module][ot-geo-module],
  [LocationProcessor][ot-locproc]).
  - The phone counts as inside when the distance is at most the radius plus
    the fix's accuracy.
  - A change counts only once it has held for a dwell time, so a fix that
    jumps across the edge doesn't send alerts back and forth.
- **Traccar and PhoneTrack check on the server** as positions arrive
  ([self-hosted notes](location-apps-self-hosted.md#what-they-show-for-nothomealone)).
  - This works the same on every phone and build.
  - An alert can only be as timely as the positions sent.
- **For us:** checking places on the server is the one approach that works
  in both builds and on the web's own data. Its timeliness depends on the
  update intervals below.

## Doze, app standby and phone makers

### Doze

What Doze does ([Doze][doze]):

- It cuts network access and ignores wake locks.
- It defers alarms, jobs and Wi-Fi scans to maintenance windows, which grow
  further apart.
- `setExactAndAllowWhileIdle` fires at most about once per 9 minutes per app.
  `setAlarmClock` fires on time.

What an exemption from battery optimisation gives:

- It keeps network and partial wake locks during Doze, though jobs and
  ordinary alarms still wait.
- It also lets the app start a foreground service from the background (see
  [above](#the-location-foreground-service)).
- Play's table of acceptable uses lists "Safety app. Apps that keep their
  users and their families safe" ([Doze][doze]).
- OwnTracks' Play build still only opens the settings list, not the direct
  dialog, to be safe ([OwnTracks BatteryOptimizingIntents (gms)][ot-batt-gms]).

Not found in the sources: whether a running location foreground service is
itself exempt from Doze's network and wake-lock cuts. It is widely assumed
(**unverified**).

### Battery Saver

- **Battery Saver can cut location** while the screen is off, by the mode the
  phone sets ([PowerManager][power-manager]):
  - GPS off;
  - all providers off;
  - requests throttled;
  - fixes only for apps in the foreground.
- **A running foreground service counts as foreground** in the last mode, so
  the location service keeps getting fixes ([permissions][perm]). In the
  other modes it gets fewer or none.
- The app reads the mode with `PowerManager.getLocationPowerSaverMode()`
  (API 28) and can tell the member that sharing is limited while Battery
  Saver is on.

### App standby buckets

([App standby][standby], [power details][power])

| Bucket | Regular jobs | Alarms | Network |
|---|---|---|---|
| Active | ~20 min per hour (Android 16+) | no limit | yes |
| Working set | 10 min per 4 h | 10 per hour | yes |
| Frequent | 10 min per 12 h | 2 per hour | yes |
| Rare | 10 min per 24 h | 1 per hour | no |
| Restricted | once a day | 1 per day | no |

- **A running foreground service keeps the app Active.**
- **Apps holding `ACCESS_BACKGROUND_LOCATION` never go to Restricted.**
  Without it, an app unused for 8 days lands there on Android 13 and later.
- **High-priority FCM is no longer limited by bucket since Android 13.**

### Phone makers' battery savers

[dontkillmyapp.com][dkma] ranks the worst: Huawei, Xiaomi, OnePlus, Samsung,
then Oppo, Vivo and realme. Pixel and stock Android are fine.

- **Xiaomi:** needs Autostart and battery saver "No restrictions"
  ([Xiaomi][dkma-xiaomi]). Without them, background work "simply does not
  work right".
- **Samsung:** sleeping and deep-sleeping app lists, which can add the app
  back on their own ([Samsung][dkma-samsung]).
  - Samsung says that since One UI 6.0, foreground services of apps
    targeting Android 14 that follow the rules work as intended.
  - Google quotes the same pledge ([Android blog][bg-consistency]).
- **Huawei:** PowerGenie kills apps not set to "Manage manually" in App
  launch ([Huawei][dkma-huawei]).
- **OnePlus:** reverts the battery exemption at random; locking the app in
  Recents helps ([OnePlus][dkma-oneplus]).
- **Oppo, realme and Vivo:** need auto-start, unrestricted battery and a pin
  in Recents ([Oppo][dkma-oppo], [realme][dkma-realme], [Vivo][dkma-vivo]).
- **What apps do about it:** a "make sharing reliable" checklist per
  manufacturer, with links to the right settings screen.
  - OwnTracks asks members to turn battery optimisation off
    ([OwnTracks Android][ot-android]).
  - AutoStarter opens some makers' autostart screens; its upkeep is
    **unverified** ([AutoStarter][autostarter]).
- Whether Android's compatibility rules forbid such killing is
  **unverified**; Samsung's pledge is the only first-hand statement found.

## Update intervals and battery

- **The cost is in GPS and the radio, not the service.**
  - AOSP's sample power profile puts GPS at about 50 mA on, a Wi-Fi scan at
    100 mA, and the cell radio at 100–300 mA while active. These are
    illustrative per-device values ([power values][aosp-power]).
  - The radio ramps up and down slowly, so many small uploads cost more than
    one batch ([network access][net-batch]).
- **Google's advice** ([battery][loc-battery], [optimize][loc-optimize]):
  - use the longest interval that works;
  - batch with `setMaxUpdateDelayMillis` at several times the interval;
  - give geofences a responsiveness of 5 minutes or more;
  - stop updates when they aren't needed.
  - Example: an interval of 10 minutes with a batch delay of 60 minutes gives
    about six fixes, delivered once an hour.
- **The system skips fixes for a background app** while the phone stays
  connected to the same Wi-Fi access point ([battery][loc-battery]).
- **Detecting movement:**
  - `TYPE_SIGNIFICANT_MOTION` is a one-shot sensor that fires on movement
    likely to change location. It is platform API, so it works in both builds
    ([motion sensors][motion]). Not every phone has one: `getDefaultSensor`
    returns null then, and the app falls back to time-based fixes.
  - Play's activity transitions (still, walking, in a vehicle) also exempt a
    foreground service start. They need the "Physical activity" runtime
    permission, `ACTIVITY_RECOGNITION`, since Android 10
    ([activity transitions][transitions], [Android 10 privacy][a10-privacy]).
- **What others use:**
  - OwnTracks defaults to "Significant" mode, about 500 m or by time, at
    balanced power. Its Move mode takes a fix every 10 seconds at high
    accuracy and costs like navigation ([OwnTracks location][ot-location]).
  - Life360 claims about 10 % of the battery a day, with GPS while driving
    ([Life360][life360]). That is the vendor's own marketing, not a
    measurement.
- **No independent battery measurement** of any location-sharing app was
  found.

## How OwnTracks and Traccar Client do it

### OwnTracks (Android, EPL-1.0)

- **Two flavors, `gms` and `oss`,** behind one `LocationProviderClient`
  interface ([interface][ot-lpc]).
  - The `oss` one ([AospLocationProviderClient][ot-aosp]):
    - uses `gps` for high accuracy;
    - otherwise registers every provider present of `fused`, `network` and
      `passive`;
    - gets single fixes with `LocationManagerCompat.getCurrentLocation`.
  - Below API 31, a lambda `LocationListener` crashes with
    `AbstractMethodError`, so the methods are written out in full.
- **An always-on foreground service** ([BackgroundService][ot-bg]):
  - restarts on boot, on app update and when the task is removed;
  - is of type `connectedDevice`, not `location`;
  - uses the significant-motion sensor for extra fixes.

  A `connectedDevice` service would be hard to justify to Play for a family
  location app (**unverified**); `location` is the type that fits.
- **"Report location" commands** arrive over its own MQTT or HTTP connection
  while the service already runs. Each one takes a single high-accuracy fix
  ([MessageProcessor][ot-msgproc]), so the app never has to start from a
  push.
- **Places:** the system's geofencing in `gms`, its own check on every fix in
  `oss` (see [Places](#places-without-play-services)).
- **Offline queue:** a Room table of up to 100,000 messages
  ([queue][ot-queue], [queue module][ot-queue-module]). It sends one at a
  time, retrying with backoff from 1 second up to 2 minutes.
- **Permissions:**
  - background location is asked for in a separate step with an explanation
    ([requester][ot-bg-perm]);
  - `oss` opens the direct battery-exemption dialog, while `gms` opens only
    the settings list ([oss][ot-batt-oss], [gms][ot-batt-gms]).

### Traccar Client (Apache-2.0)

- **The current app** is Flutter ([traccar-client][tc-app]).
  - It used Transistorsoft's background-geolocation plugin, which needs a paid
    licence for Android release builds ([plugin][transistorsoft]).
  - In 2026-05 it moved to Traccar's own SDK ([pubspec][tc-pubspec]).
- **The SDK is a Kotlin Multiplatform library**: Apache-2.0, built on
  SQLDelight, Ktor and Koin ([traccar-client-sdk][tc-sdk-repo]).
  - Its `TrackerService` is a foreground service of type `location`.
  - It uses `FusedLocationSource` when Play services are present, otherwise
    `AndroidLocationSource` on the platform providers.
  - A `setAndAllowWhileIdle` alarm sends a heartbeat, and a wake lock is held
    while it works.
  - Its build depends on `play-services-location` outright, and stop
    detection uses Play geofences ([build][tc-sdk-build],
    [GeofenceDetector][tc-sdk-geofence]).

  So it can't go into our `fdroid` build as it is. Its design is still the
  closest match to ours.
- **Offline:** positions queue in SQLite and go one per request, with backoff
  from 5 seconds to 5 minutes, waiting while offline
  ([TrackerEngine][tc-engine]).
- **Push commands** come by Firebase: a single position, periodic, or stop
  ([push_service][tc-push]).
- **The older native client:**
  - has `regular` and `google` flavors;
  - uses `AndroidPositionProvider` on the platform providers, or
    `GooglePositionProvider` on the fused provider;
  - runs a `location` foreground service;
  - keeps an SQLite queue retried every 30 seconds
    ([traccar-client-android][tc-old]).

## Offline and "locate now"

### Sending when offline

- **Both apps queue positions in a local database** and send the oldest
  first, retrying with backoff. Both send one position per request.
- **One request per batch saves the radio** ([network access][net-batch]).
- **What this suggests for us:**
  - Queue positions in the app's Room database, already in `shared`
    ([mobile-app 0006](../../mobile-app/decisions/0006-secure-storage-cache-offline.md)).
  - Send them in batches, each position with an id made on the phone, so a
    retry doesn't store it twice.
- **The data is small:** about 150–300 bytes of JSON a position, so one a
  minute comes to about 0.2–0.45 MB a day before HTTP overhead, which
  batching keeps low (**unverified** estimate).

### "Locate now" through push

- **What a push lets the app do.** A high-priority FCM message, or the
  member having turned off battery optimisation, lets the app start a
  foreground service from the background ([background start][fgs-bg-start]).
  A `location` service started that way also needs
  `ACCESS_BACKGROUND_LOCATION` ([service types][fgs-types]). So "locate now"
  works from a push alone only for a member who granted "Allow all the
  time". For the others, tapping the push's notification can start the
  service with the foreground grant ([background start][fgs-bg-start]).
- **FCM may lower a message's priority.** FCM judges each install by the
  last 7 days.
  - High priority "should result in user-facing notifications"; otherwise
    FCM may downgrade it ([FCM priority][fcm-priority]).
  - A downgraded message can't start the service.
  - A visible notification ("Anna asked where you are") keeps the priority
    and tells the member what happened.
- **The Play build's embedded FCM distributor** receives the raw FCM intent
  without the Firebase SDK ([FirebaseReceiver][up-fcm-receiver]). Its
  gateway forwards the web push `Urgency` and `TTL` headers ([wp_fcm][up-wpfcm]).
  Three things are **unverified** and need a test on a real phone:
  - whether FCM turns `Urgency: high` into Android's high priority;
  - whether the exemption reaches that receiver;
  - how the app reads the priority it got.
- **Other UnifiedPush distributors:** the spec has the distributor bind the
  app's `RAISE_TO_FOREGROUND` service for 5 seconds. That lets the app start
  a foreground service without an unrestricted battery setting
  ([UnifiedPush Android spec][up-spec]).
  - The connector provides the service and holds a wake lock while
    delivering ([RaiseToForegroundService][up-raise]).
  - ntfy binds it only while ntfy itself runs in the foreground or has a
    foreground service, which it does when it keeps its own connection
    ([ntfy RaiseAppToForeground][ntfy-raise]).
  - `ACCESS_BACKGROUND_LOCATION` is still needed.
- **Without a foreground service** the app counts as background, so the
  30-minute throttle applies. A single fix request is answered from a fix up
  to 30 seconds old if there is one ([AOSP LocationProviderManager][aosp-lpm]);
  whether a fresh fix comes at all otherwise is **unverified**.
- **If sharing already runs a location service,** "locate now" only raises
  its accuracy for a while, as OwnTracks does. Nothing new has to start.
- **The push payload doesn't fit yet.** Today a push carries a notification
  to show: `{ v, id, title, body, link, tag }`
  ([notifications 0008](../../notifications/decisions/0008-mobile-app-push.md)).
  "Locate now" needs a push the app acts on, and quiet hours and the
  per-type switches must not block it. That is for the technical approach.

## Recommended approach

For the [technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e) to
decide; nothing here is agreed yet.

1. **One interface for locations, two implementations.**
   - A `LocationSource` interface lives in common Android code, bound per
     flavor through Koin as decision 0011 lays out.
   - `play` uses the fused provider.
   - `fdroid` uses `LocationManager` through `LocationManagerCompat`:
     - `fused` when the phone has it (API 31+);
     - otherwise `gps` with `network` where present, and `passive` alongside.
   - It follows OwnTracks' `oss` client, including the explicit
     `LocationListener` below API 31.
2. **A `location` foreground service while sharing is on.**
   - **Why a service:** without one, the platform gives a few fixes an hour,
     or one per 30 minutes in AOSP, and phone makers kill background work.
     The service keeps the app Active. Its notification also shows a Child
     that sharing is on, which Android 17's indicator does anyway.
   - **When it starts:** when the member switches sharing on, on boot and
     after an app update, all allowed with background permission.
   - **When it stops:** when sharing is paused or switched off.
3. **Adaptive updates, not a fixed rate.**
   - **Still:** balanced or low power, about every 15 minutes, batched up to
     an hour, with the significant-motion sensor (both builds) or activity
     transitions (`play`) waking it.
   - **Moving:** high accuracy, about a minute or 100 m apart, until still
     again.
   - **Live**, while someone looks at the map or after "locate now": high
     accuracy for a few minutes, then back.
   - The exact numbers are for the technical approach and need measuring on
     real phones.
4. **Places checked on the server** from the positions sent, the same in
   both builds. Moving mode keeps arrivals timely. Checking on the phone, as
   OwnTracks' `oss` build does, can come later if server checks prove too
   slow.
5. **A permission flow in steps.**
   - Ask for precise and approximate location in context, then explain
     background in Play's required words and send the member to Settings.
   - Then come the battery exemption and the unused-app exemption.
   - Then a per-maker checklist for Xiaomi, Samsung, Huawei, OnePlus, Oppo,
     realme and Vivo.
   - In `play`, "Physical activity" too, if activity transitions are used.
   - A member who declines background still shares while the service started
     in the app runs, but sharing doesn't come back after a reboot or a kill,
     and "locate now" needs a tap.
   - The app shows what is missing, and Battery Saver limiting location, as
     "sharing may stop" rather than failing silently.
   - `fdroid` may open the battery dialog directly; `play` does so under
     Play's "safety app" use.
6. **Offline queue and batched uploads.**
   - Positions go into Room with an id made on the phone.
   - They are sent in batches from within the service, when a batch is
     delivered or a "locate now" or move begins.
   - Retries back off up to a few minutes, and the queue has a cap.
7. **"Locate now" by push.**
   - **Payload:** a push of its own kind, high urgency, that also shows a
     short notification.
   - **If the service runs:** it switches to live mode.
   - **If not, and the member granted background:** the app starts the
     service for one fix and stops it.
   - **Otherwise:** the notification asks the member to tap it, which starts
     the service for one fix.
   - **To test first on real phones:** the FCM priority path through the
     embedded distributor, and ntfy's.
8. **Play submission planned as a task of its own.**
   - **Declarations:**
     - background location, declared as one feature: "share your location
       with your family";
     - the `location` service type;
     - fine location, from 2027-01-27.
   - **Material:** the disclosure screen, the video, and the privacy policy
     update.
   - **Policy check:** the monitoring-app rules, against the
     [sharing decision](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).
   - **Timing:** allow weeks for the review.

Outside location: `targetSdk` 37 needs `ACCESS_LOCAL_NETWORK` for a server on
the home network, and Play wants a declaration for it from 2027-08-25. That
concerns the whole app.

## Sources

[perm]: https://developer.android.com/develop/sensors-and-location/location/permissions
[perm-runtime]: https://developer.android.com/develop/sensors-and-location/location/permissions/runtime
[perm-bg]: https://developer.android.com/develop/sensors-and-location/location/permissions/background
[perm-request]: https://developer.android.com/training/permissions/requesting
[a10-privacy]: https://developer.android.com/about/versions/10/privacy/changes
[a11-loc]: https://developer.android.com/about/versions/11/privacy/location
[a15]: https://developer.android.com/about/versions/15/behavior-changes-15
[a16]: https://developer.android.com/about/versions/16/behavior-changes-all
[a17-changes]: https://developer.android.com/about/versions/17/behavior-changes-17
[a17-blog]: https://android-developers.googleblog.com/2026/03/location-privacy.html
[hibernation]: https://developer.android.com/topic/performance/app-hibernation
[fgs-types]: https://developer.android.com/develop/background-work/services/fgs/service-types
[fgs-bg-start]: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start
[fgs-timeout]: https://developer.android.com/develop/background-work/services/fgs/timeout
[fgs-manager]: https://developer.android.com/about/versions/13/changes/fgs-manager
[bg-limits]: https://developer.android.com/about/versions/oreo/background-location-limits
[aosp-lpm]: https://github.com/aosp-mirror/platform_frameworks_base/blob/main/services/core/java/com/android/server/location/provider/LocationProviderManager.java
[aosp-settings]: https://github.com/aosp-mirror/platform_frameworks_base/blob/main/services/core/java/com/android/server/location/injector/SystemSettingsHelper.java
[aosp-geofence]: https://github.com/aosp-mirror/platform_frameworks_base/blob/main/services/core/java/com/android/server/location/geofence/GeofenceManager.java
[aosp-power]: https://source.android.com/docs/core/power/values
[play-bg]: https://support.google.com/googleplay/android-developer/answer/9799150
[play-review]: https://support.google.com/googleplay/android-developer/answer/9214102
[play-fgs]: https://support.google.com/googleplay/android-developer/answer/13392821
[play-loc-policy]: https://support.google.com/googleplay/android-developer/answer/16558241
[play-preview]: https://support.google.com/googleplay/android-developer/answer/16909972
[play-stalker]: https://support.google.com/googleplay/android-developer/answer/9888380
[play-monitoring]: https://support.google.com/googleplay/android-developer/answer/12955211
[gms-loc-maven]: https://dl.google.com/android/maven2/com/google/android/gms/play-services-location/maven-metadata.xml
[gms-priority]: https://developers.google.com/android/reference/com/google/android/gms/location/Priority
[gms-request]: https://developers.google.com/android/reference/com/google/android/gms/location/LocationRequest.Builder
[lm]: https://developer.android.com/reference/android/location/LocationManager
[lm-request]: https://developer.android.com/reference/android/location/LocationRequest.Builder
[lrc]: https://developer.android.com/reference/androidx/core/location/LocationRequestCompat
[androidx-core-maven]: https://dl.google.com/android/maven2/androidx/core/core/maven-metadata.xml
[microg]: https://github.com/microg/GmsCore/wiki
[geofencing]: https://developer.android.com/develop/sensors-and-location/location/geofencing
[loc-battery]: https://developer.android.com/develop/sensors-and-location/location/battery
[loc-optimize]: https://developer.android.com/develop/sensors-and-location/location/battery/optimize
[motion]: https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion
[transitions]: https://developer.android.com/develop/sensors-and-location/location/transitions
[power-manager]: https://developer.android.com/reference/android/os/PowerManager
[doze]: https://developer.android.com/training/monitoring-device-state/doze-standby
[standby]: https://developer.android.com/topic/performance/appstandby
[power]: https://developer.android.com/topic/performance/power/power-details
[net-batch]: https://developer.android.com/develop/connectivity/network-ops/network-access-optimization
[bg-consistency]: https://android-developers.googleblog.com/2023/05/improving-consistency-of-background-work-on-android.html
[dkma]: https://dontkillmyapp.com/
[dkma-xiaomi]: https://dontkillmyapp.com/xiaomi
[dkma-samsung]: https://dontkillmyapp.com/samsung
[dkma-huawei]: https://dontkillmyapp.com/huawei
[dkma-oneplus]: https://dontkillmyapp.com/oneplus
[dkma-oppo]: https://dontkillmyapp.com/oppo
[dkma-realme]: https://dontkillmyapp.com/realme
[dkma-vivo]: https://dontkillmyapp.com/vivo
[autostarter]: https://github.com/judemanutd/AutoStarter
[life360]: https://www.life360.com/blog/does-life360-drain-phone-battery
[fcm-priority]: https://firebase.google.com/docs/cloud-messaging/android/message-priority
[ot-android]: https://owntracks.org/booklet/features/android/
[ot-location]: https://owntracks.org/booklet/features/location/
[ot-2155]: https://github.com/owntracks/android/issues/2155
[ot-lpc]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/location/LocationProviderClient.kt
[ot-aosp]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/oss/java/org/owntracks/android/location/AospLocationProviderClient.kt
[ot-bg]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/services/BackgroundService.kt
[ot-msgproc]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/services/MessageProcessor.kt
[ot-geo-module]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/oss/java/org/owntracks/android/di/GeofencingCapabilityModule.kt
[ot-locproc]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/services/LocationProcessor.kt
[ot-queue]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/kotlin/org/owntracks/android/data/repos/RoomBackedMessageQueue.kt
[ot-queue-module]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/di/MessageQueueModule.kt
[ot-bg-perm]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/main/java/org/owntracks/android/ui/mixins/BackgroundLocationPermissionRequester.kt
[ot-batt-oss]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/oss/java/org/owntracks/android/ui/status/BatteryOptimizingIntents.kt
[ot-batt-gms]: https://github.com/owntracks/android/blob/2edb90b7a931e1e07b411f88d4ce4bffc503eb1f/project/app/src/gms/java/org/owntracks/android/ui/status/BatteryOptimizingIntents.kt
[tc-app]: https://github.com/traccar/traccar-client
[tc-pubspec]: https://github.com/traccar/traccar-client/blob/1cf50e845f029264bb53cc158afa72f957f2ba23/pubspec.yaml
[tc-push]: https://github.com/traccar/traccar-client/blob/1cf50e845f029264bb53cc158afa72f957f2ba23/lib/push_service.dart
[transistorsoft]: https://pub.dev/packages/flutter_background_geolocation
[tc-sdk-repo]: https://github.com/traccar/traccar-client-sdk
[tc-sdk-build]: https://github.com/traccar/traccar-client-sdk/tree/ffe30e2919ca7ff58f48c62d23b8694c39e28714/core
[tc-sdk-geofence]: https://github.com/traccar/traccar-client-sdk/blob/ffe30e2919ca7ff58f48c62d23b8694c39e28714/core/src/androidMain/kotlin/org/traccar/client/GeofenceDetector.kt
[tc-engine]: https://github.com/traccar/traccar-client-sdk/blob/ffe30e2919ca7ff58f48c62d23b8694c39e28714/core/src/commonMain/kotlin/org/traccar/client/TrackerEngine.kt
[tc-old]: https://github.com/traccar/traccar-client-android/tree/190ad19ac86941b3492d4c18d20269749f8a1cd8/app/src
[up-spec]: https://unifiedpush.org/developers/spec/android/
[up-raise]: https://github.com/UnifiedPush/android-connector/blob/14427332043a46eb285676c97637f8842814a686/connector/src/main/java/org/unifiedpush/android/connector/internal/RaiseToForegroundService.kt
[up-fcm-receiver]: https://github.com/UnifiedPush/android-embedded_fcm_distributor/blob/43c678683438b4189d453587a93182fd37fe0335/embedded_fcm_distributor/src/main/java/org/unifiedpush/android/embedded_fcm_distributor/impl/FirebaseReceiver.kt
[up-wpfcm]: https://codeberg.org/UnifiedPush/common-proxies/src/branch/main/rewrite/wp_fcm.go
[ntfy-raise]: https://github.com/binwiederhier/ntfy-android/blob/63fc4c2114e15bb8b069cda166ff2d267a556e09/app/src/main/java/io/heckel/ntfy/up/RaiseAppToForeground.kt
