# Location on Android

How the Android app takes and sends positions in the `play` and `fdroid`
builds, from [0003](decisions/0003-android-collection.md),
[0004](decisions/0004-sending-and-offline-queue.md) and
[0007](decisions/0007-live-position-and-locate-now.md). The app supports
Android 8.0 (API 26) and newer
([mobile-app 0008](../mobile-app/decisions/0008-minimum-android-version.md)).

What [0012](decisions/0012-one-location-switch.md) changes is **built**, and only in
[With one location switch](#with-one-location-switch). The rest holds as it stands with a
server from before it, and in app 0.13.0 and older.

## The location source

- `LocationSource` in `shared`'s common code: request updates for a mode, a
  single fresh fix, and stop. Each fix carries latitude, longitude, accuracy
  in metres and the time it was taken.
- **`play`:** the fused provider (`play-services-location`), in
  `androidApp/src/play/` only.
- **`fdroid`:** `LocationManager` through `LocationManagerCompat`: the `fused`
  provider on API 31 and newer; otherwise `gps`, with `network` where the
  phone has it and `passive` alongside; an explicit `LocationListener` below
  API 31.
- Bound per flavor through Koin; `mobile:check` keeps `play-services-location`
  out of `fdroid` ([mobile-app 0011](../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
- The battery level is read with each fix and sent with it
  ([0008](decisions/0008-first-version-and-later.md#decision)).

## The location service

A `location` foreground service runs while the member shares, while "Use my
location for my own reminders" is on and a reminder about themselves is set
([own reminders](#own-reminders)), or while connections need it
([for connections](#for-connections)).

- **Starts:** when the member switches sharing on (or a Child without control
  first opens the app with sharing set), when a pause ends, on
  `BOOT_COMPLETED` and on `MY_PACKAGE_REPLACED`; the last two need background
  permission. The app checks again each time it comes back to the
  foreground, and when the live event `location.own-location-changed` tells
  it, while open, that the member's location was changed on another device.
  No push makes a closed app check.
- **When a pause ends:** the phone learns the end when the member pauses on
  it, and from `GET /api/v1/location/sharing` whenever a check finds sharing
  paused, as after an upload's answer saying `paused`, which doesn't carry
  the end. While the app runs, it checks again then. With the app closed, an
  inexact alarm (`setAndAllowWhileIdle`: it may come some minutes late, in
  Doze too, and needs no permission, which an exact one would) wakes it, and
  it starts the service as at boot, with background permission; the server's
  answer decides as ever.
  On Android 12 and newer Android lets the service start from that alarm
  only with battery optimisation off ([step 3](#permissions-in-steps));
  otherwise sharing starts again when the app next opens. A reboot drops the
  alarm, and the start at boot finds the pause again. A stop, sharing off,
  losing edit and sign-out cancel it.
- **Stops:** when the member pauses or stops, signs out, loses edit, or the
  module is switched off. A pause or stop on this phone, or a change leaving
  nobody to see the member, stops it as soon as the server accepts the
  change, a "locate now" run too, and the positions it queued go unsent. The
  app learns of losing edit or the module from an upload's answer (403, or
  404 `module-switched-off`) or from a permissions-changed event; a pause or
  stop set on another device, from `sharing` in the answer
  ([api.md](api.md#routes)).
  When own reminders or connections still need it, a pause or stop doesn't end it
  for good ([own reminders](#own-reminders)).
- **Its notification** says what the location is used for, in a low-importance
  channel. Its title is "Using your location" until the server has said what
  for. Then it says that the member shares and with whom, or, while nobody in
  the family sees them, that it is used for their own reminders, for
  [connections](#for-connections) or for both.
- **Uploads run inside it,** not in a `dataSync` service.
- **Not on a shared device:** sharing can't be switched on in a session signed
  in as a shared device
  ([accounts 0007](../accounts-and-access/decisions/0007-shared-devices.md)).
- **The one-time notice:** a Child sees, when their sharing first starts, that
  they share and with whom ([0002](decisions/0002-child-control-and-consent.md#decision));
  the app records it with `notice-shown`.
- **Phone state:** the service sends `PUT /api/v1/location/phone-state` when
  location is switched off or the permission revoked, and when it is back.

### Own reminders

For a member's own reminders at a place ([reminders.md](reminders.md),
[0011](decisions/0011-reminders-at-a-place.md)), the phone also sends while they
share with nobody.

- **What it sends for** is the server's word: sharing, only own reminders,
  connections or both, or nothing. The phone reports what it can send for with
  `PUT /api/v1/location/sending/phone`, and the answer says what to send for.
  Nothing is sent before that check. On a server without that route it asks
  `PUT /api/v1/location/reminders/phone`, about own reminders alone; one older
  than reminders at a place answers 404 there too, which counts as no.
- **Checked again** while the service runs: when the app comes back to the
  foreground, the connection comes back, sharing is switched on, a pause ends, or
  the member's reminders or the switch change. Each upload's answer says it too,
  in `sharing` and `sendFor` (`sendForOwnReminders` from an older server).
- **From sharing to own reminders only:** the phone clears its queue, so
  positions queued before a pause or stop never go out as shared. A pause or stop
  on this phone stops the service first, then starts it again for own reminders
  alone.
- **From own reminders only to sharing:** the queue stays. The server sorts each
  position by when it was taken, so one taken while nobody saw the member is
  never shared.
- **The switch** is in the reminders list's options, in Your location and in the
  pause panel.
- **Whether the phone can send for this** is said by `SendingWithoutSharing`
  alone. The screens ask it for the offer and the switch
  ([reminders.md](reminders.md#on-an-iphone)).

### For connections

The phone sends for what connections are told as it does for own reminders, also while
the member shares with nobody
([integrations 0008](../integrations/decisions/0008-places-for-connections.md#when-the-phone-sends-for-it)):

- **Only while** the member allowed it without sharing, a place is ticked, and a
  connection or webhook asks for it. The server works that out, and the phone
  follows its `sendFor`.
- **A pause or stop** ends the service for good only when neither own reminders nor
  connections still need it. The queue is cleared as above.
- **Its notification** says "Used to tell connections which places you're at. Nobody
  in the family sees it.", and names own reminders too when both use it.
- **Checked again** also when the member changes the choice on this phone or ticks a
  place there. A start decided elsewhere reaches it when the app next opens, a stop
  with its next upload.
- **The switch** is in Your location, under "What connections know", and where the
  member pauses or stops sharing.
- **An app too old for this** sends only while the member shares, and they are told
  "Update NotHomeAlone on your phone".

## Modes

Starting values, not yet measured. They are measured on real phones and
tuned without a new ADR after the feature is live, in
[their own Task](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04)
([For the build](#for-the-build)):

| Mode | Accuracy | Interval | Batching | Until |
| --- | --- | --- | --- | --- |
| **Still** | Balanced | 15 minutes | fixes up to 60 minutes late | significant motion, or (in `play`) an activity transition to walking or driving |
| **Moving** | High | 60 seconds, at least 50 m apart | none | positions within 100 m for 5 minutes, or (in `play`) a transition to still |
| **Live** | High | 10 seconds | none | 5 minutes after the last "locate now" or the last answer saying `watched`, then the mode before |

- Movement is detected with `TYPE_SIGNIFICANT_MOTION` in both builds; a phone
  without it stays on time-based fixes. In `play`, activity transitions only
  when the member granted "Physical activity".
- **Moving or not** goes with each position as `moving`, from the mode under
  live. It is left out until a movement signal, a fix over 100 m away or 5
  minutes in one place told, as the service starts in moving mode without
  knowing ([0010](decisions/0010-who-is-moving.md)).
- `fdroid` below API 31 has no batching: still mode asks for one fix every 15
  minutes from a timer in the service.
- With approximate location only, the app shares what it gets and says
  "Approximate location only".

## Permissions, in steps

Each step is explained before it is asked. The screen counts the steps this
phone needs, "Step 2 of 5", with "optional" on physical activity:

1. **Location** when the member switches sharing on: a screen of our own that
   opens with Play's required words
   ([the disclosure](play-submission.md#the-disclosure-screen)), as Play wants
   them before the first location prompt. Then fine and coarse in one request.
2. **Background** on Android 10 and newer: the same words again, for a member
   who starts here with location already allowed, naming the setting by
   `getBackgroundPermissionOptionLabel()`, then Settings. The member may
   decline.
3. **Battery optimisation off:** the direct
   `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` dialog in both builds; if
   Play's review refuses it, `play` opens the battery settings list instead.
4. **Unused-app restrictions off** on Android 12 and newer, through
   `createManageUnusedAppRestrictionsIntent()`.
5. **A checklist per phone maker** for Xiaomi, Samsung, Huawei, OnePlus, Oppo,
   realme and Vivo, linking to the right settings screen where one exists.
6. **"Physical activity"**, in `play` only, optional.

- **For own reminders,** the steps start from the offer "For your own reminders",
  which comes after a reminder about yourself is saved while your own location
  isn't in use. It takes the place of step 1 and opens with the same disclosure,
  then come Android's prompt and the other steps. With the permissions granted
  already, the offer is a single screen ([design](design/reminders.html#android)).
- **For connections,** the steps start the same way from the offer "What connections
  know", which opens when the member turns the choice on, or allows it without
  sharing after an earlier yes
  ([design](../integrations/design/places-for-connections.html#android)).
- **Allowed away from this phone,** the steps open by themselves the first time the
  app opens after, once on each install: for a Child without control whose sharing
  is on, and for a member who said yes to connections on the web.
- A member who declines background still shares while a service started in
  the app runs; sharing doesn't come back after a reboot, a kill, or a pause
  that ends with the app closed, and "locate now" needs a tap.
- What is missing shows in the app, never silently: background permission,
  battery optimisation, location switched off, and Battery Saver limiting
  location (`PowerManager.getLocationPowerSaverMode()`), as "Sharing may
  stop".

## The offline queue

From [0004](decisions/0004-sending-and-offline-queue.md#decision):

- **`location_queue`** in the app's Room database in `shared`: the position's
  UUID made on the phone, latitude, longitude, accuracy, the time taken, the
  mode, whether the phone was moving, and the battery level. Every fix goes in
  first, connected or not.
- **Cap:** 10,000 positions; past it the oldest are dropped.
- **Sign-out** clears it with the rest of Room
  ([mobile-app 0006](../mobile-app/decisions/0006-secure-storage-cache-offline.md));
  unsent positions are lost and sharing stops.
- **When it sends:** as soon as a fix arrives in live mode; every 2 minutes in
  moving mode; when a batch is delivered in still mode; at once when moving or
  live mode begins; and when the connection comes back.
- **How:** `POST /api/v1/location/positions`, at most 100 a request, oldest
  first, through the generated API client with the bearer session
  ([mobile-app 0004](../mobile-app/decisions/0004-generated-api-client.md)).
- **Answers:** 2xx removes the batch (positions in `refused` are logged); 422
  drops the batch and logs it; 401 stops sending until the member signs in
  again; 403 (no edit any more), or 404 `module-switched-off`, clears the
  queue and stops the service, as the platform answers a switched-off module
  with 404 ([modules spec](../modules/spec.md#switching-a-module-on-or-off)); a
  network error, a timeout or 5xx retries.
- **Retries:** back off from 15 seconds, doubling, up to 5 minutes, with
  jitter; a connection coming back sends at once.

## Locate now

From [0007](decisions/0007-live-position-and-locate-now.md#decision): a push
with `action: "locate"` shows a short notification, "Anna asked where you
are", in a silent channel of its own, then:

- the service runs: it switches to live mode;
- it doesn't, and the member granted background: the app starts the service
  for live mode and stops it after, unless sharing is on, or own reminders or
  connections need it;
- otherwise: tapping the notification starts it.

A run the push or the tap starts is live from its start, and like any run
sends nothing until the server says it may. It stops when live
mode ends, dropping what it took, unless the server said so by then. Each
step is logged, so a real phone shows which path a push took
([measuring.md](measuring.md#testing-locate-now)).

An app that predates `action` shows the notification and does nothing else.

## With one location switch

**Built** ([0012](decisions/0012-one-location-switch.md)). With a server that has the switch, it
replaces what this file says above where the two differ:

- **The service runs** only while location is On and something needs it: a person sees the
  member, a reminder about themselves is set, or integrations ask. Otherwise nothing is
  sent and there is no notification.
- **A pause or Off always ends it,** and clears the queue. Nothing goes on for own
  reminders or connections. The end of a pause starts it again as today. For that the app
  always reads the end, also when it sends only for reminders or integrations and the
  pause was set elsewhere. App 0.13.0 doesn't then.
- **Step 1 is "Turn on location",** wherever it opens from. It has the disclosure first,
  then who will see the member, then Continue and "Not now". It replaces the offers "For
  your own reminders" and "What connections know", and "Share your location" for all but a
  Child without control.
- **Location is saved as On only at Continue,** and Android's prompt comes after it.
  App 0.13.0 saves sharing before the disclosure opens. "Not now" and Back change nothing.
- **With location allowed all the time already,** a panel asks the same without the disclosure.
- **On, but this phone doesn't allow it:** a row under the switch says so, with "Allow".
  When the app next opens on a phone that hasn't allowed it, and location is On and
  needed, the disclosure opens by itself, once on each install.
- **The switches** for own reminders and connections are gone from Your location, the reminders
  list and the pause panel.
- **Its notification** says "integrations" where it says "connections" today. The design
  has [each mix of uses](design/one-switch.html#phone-you).

## For the build

- Measure battery use and fix quality per mode on real phones, and tune the
  values above ([0003 › For the build](decisions/0003-android-collection.md#for-the-build)),
  as [measuring.md](measuring.md) says. **Moved out of the build**, to after
  the feature is live, in
  [Location on Android: measure battery and fix quality on real phones, and tune](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04);
  until then the [Modes table](#modes) holds the starting values, not yet
  measured.
- Test the "locate now" push paths on real phones: FCM's priority through the
  embedded distributor, the background start exemption, and ntfy's
  `RAISE_TO_FOREGROUND`; where one fails, the notification's tap starts the
  service ([0007 › For the build](decisions/0007-live-position-and-locate-now.md#for-the-build)).
- The Play submission as a Task of its own: the background location and
  `location` service type declarations, the fine location declaration from
  2027-01-27, the disclosure screen, the video, the privacy policy, and a
  check of the monitoring-app rules against
  [0001](decisions/0001-family-map-and-who-shares.md). All of it is in
  [play-submission.md](play-submission.md).
