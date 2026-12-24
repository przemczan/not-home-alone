# Measuring location sharing on a phone

How to measure battery use and fix quality per mode on a real phone, with
the debug build of the Android app. The values come from the
[Modes table](android.md#modes); measuring may change them without a new
ADR ([0003](decisions/0003-android-collection.md#decision)).

Measure on a Pixel, a Samsung and a Xiaomi, with both builds (`play` and
`fdroid`): they take positions from different sources.

## What the debug build logs

The debug build writes every step of the location service to a log on the
phone, and shows a summary on a screen of its own. The release build has
neither.

- **`journal.csv`:** one row for each thing the service did, with the
  battery read at that moment.
- **`fixes.csv`:** one row for each position, with its accuracy.

Both live in the app's own files, in `location-measuring/`. Past 5 MB a file
becomes `*.previous.csv` and a new one starts; the one before that is
deleted.

**These files hold the member's positions.** They stay on the phone, in the
debug build only. Uninstalling the app, clearing its data or tapping
**Clear** deletes them. Share them only with whoever tunes the app.

## 1. Install the debug builds

From the repository's root:

```sh
pnpm mobile:build
```

This builds `assemblePlayDebug` and `assembleFdroidDebug`. The APKs are:

- `apps/mobile/androidApp/build/outputs/apk/play/debug/androidApp-play-debug.apk`
- `apps/mobile/androidApp/build/outputs/apk/fdroid/debug/androidApp-fdroid-debug.apk`

Both have the same application ID, so a phone holds one at a time: measure
one build, uninstall it, then the other. Install with
`adb install -r <apk>`, or copy the APK to the phone and open it.

The debug build shows two icons: **NotHomeAlone** and **Location
measuring**.

## 2. Sign in and switch sharing on

1. Sign in as a member who may share their location.
2. Switch sharing on in the app: open Location, tap the dots, and pick someone
   under **Who sees you** (if sharing is off, tap **On** first). The app asks
   for each permission in steps.
3. Give the app every permission it asks for, background location
   included, and switch battery optimisation off for it. On a Samsung or a
   Xiaomi, go through the phone-maker checklist the app shows as well.
4. Open **Location measuring**: it says **Running** and the mode.

Before each run, tap **Clear**, so the summary holds that run only.

## 3. Run each mode

Unplug the phone for each run: time while charging doesn't count towards
battery use. Note the phone, the build and the times as you go.

- **Still:** put the phone on a table for at least 2 hours, screen off,
  unplugged. Don't touch it.
- **Moving:** walk or drive for at least 30 minutes, phone in a pocket or a
  bag, screen off.
- **Live:** open the family map on the web app on another device and keep
  it open. It keeps the phone in live mode. Run at least 30 minutes.

To watch the service as it runs, plug the phone into a computer and run:

```sh
adb logcat -s NHA-Location
```

## 4. Read the summary

Open **Location measuring** and tap **Refresh**. One column per mode:

| Row | What it is |
| --- | --- |
| Time | How long the service ran in the mode |
| Wake-ups, Wake-ups / h | How often the location source woke the service, with one fix or a batch |
| Fixes | Positions taken |
| Accuracy median m, 90th m | Half the fixes, and nine in ten, were at least this accurate |
| Uploads, Positions sent | Requests sent, and positions the server stored |
| Failed uploads | Requests that didn't store: a retry, or a batch dropped |
| Unplugged | Of the time, how much was measured unplugged |
| Battery % / h | Battery level lost per hour, unplugged |
| mAh / h | Charge used per hour, from the battery's charge counter; finer than the percent, but missing on phones without one |

The screen also lists the tuning values the build runs with.

## 5. Share the log

Tap **Share log** and send the files to yourself, by email or to a drive.
Each run gives up to four files: `journal.csv`, `fixes.csv` and their
`.previous.csv` files.

`journal.csv` has one row for each event:

| Column | What it holds |
| --- | --- |
| `time` | When it happened, ISO 8601 in UTC |
| `event` | `service-started`, `service-stopped`, `mode`, `fixes` (one wake-up), `upload`, `refused`, `dropped`, `phone-state`, `locate` |
| `mode` | `still`, `moving` or `live`, for `mode`, `fixes` and `upload` |
| `count` | Fixes delivered, positions uploaded, refused or dropped |
| `accuracy_min_m`, `accuracy_median_m`, `accuracy_max_m` | The accuracy of a delivery's fixes, in metres |
| `battery_percent` | The battery level |
| `charge_uah` | The charge left in µAh; empty when the phone doesn't say |
| `charging` | `true` when plugged in |
| `detail` | Why the service stopped, an upload's outcome (`stored`, `retry`, …), why positions were dropped or refused, the phone state, a "locate now" step |

`fixes.csv` has one row for each position: `taken_at`, `mode`, `latitude`,
`longitude`, `accuracy_m`. Open it on a map to see where the positions
landed against where the phone was.

Some phones report `charge_uah` in other units, or not at all. Compare
`mAh / h` only between runs on the same phone.

## 6. What good looks like

Compare each column with the [Modes table](android.md#modes):

- **Still:** few wake-ups, about one an hour with batching (four fixes in
  each). Battery use close to the phone's idle drain.
- **Moving:** about one fix a minute while the phone moves; accuracy within
  tens of metres; the mode ends some 5 minutes after you stop.
- **Live:** about six fixes a minute; uploads at each fix with no failures
  while online.
- **Everywhere:** no failed uploads while the phone is online, and a 90th
  percentile accuracy that still puts the member in the right place on the
  map.

## Testing "locate now"

Whether each path of [0007](decisions/0007-live-position-and-locate-now.md#for-the-build)
works can only be seen on real phones. You need two members who share with
each other: the asker on the web app or another phone, and the located phone
with a `play` build (FCM, the embedded distributor) or an `fdroid` build with
ntfy. Plug the located phone into a computer and run:

```sh
adb logcat -s NHA-Location
```

Test on a Pixel and an older Samsung, each with the `play` build and then
the `fdroid` build. For `fdroid`, install ntfy first and pick it as the push
distributor. The server must run a version with the locate route.

On the asker's map, open the member and tap **Locate now**. Try each
case in this order, a minute apart (the server allows one ask a minute):

1. **Foreground:** the app is open on the map.
2. **Background:** press Home, wait a minute.
3. **Swiped away:** swipe the app out of Recents, wait a minute.
4. **Dozing:** screen off and unplugged for at least 5 minutes. Or, plugged
   in: `adb shell dumpsys battery unplug && adb shell dumpsys deviceidle force-idle`,
   then ask; afterwards `adb shell dumpsys deviceidle unforce && adb shell dumpsys battery reset`.
5. **Service off:** stop sharing in the app and swipe the app away, then, as
   the same member on the web app, switch sharing on again in Location ›
   Sharing. The server now says the member shares while the phone's service
   doesn't run. Ask. With background location granted, the push starts the
   service, which keeps running once it hears the member shares.
6. **Tap fallback:** set the app's location permission to "Only while using
   the app", then stop the service as in case 5: stop sharing in the app,
   swipe the app away, and switch sharing on from the web. Ask, then tap the
   notification.

On `fdroid`, run the cases with ntfy's defaults, then cases 3–5 again with
its `RAISE_TO_FOREGROUND` switched the other way.

Each push logs `locate now: push received (priority=unknown, doze=on|off, bucket=…)`,
then the path it took: `service running, live mode`, `service started from
the push`, `start refused (<exception>), waiting for a tap` or `no
background permission, waiting for a tap`; a tap logs `notification tapped`
and `started from the tap`. The connector doesn't pass on FCM's priority, so
it reads `unknown`; Doze and the standby bucket say what Android allowed. A
start refused inside the service logs `the location service may not run now`.
A run started by the push ends with `service stopped: LocateEnded` unless the
member shares. The debug build logs these as `locate` rows of the journal.

On the server, look for `Locate now pushed` (or `Locate now refused: …`) and
`App push sent` at info level.

**What good looks like:** the notification "Anna asked where you are" shows
silently, the position moves on the asker's map within 10–20 seconds, and
"Locating…" ends. Without a tap, cases 1–5 should all locate; note the phone,
the build and the lines for any case that waits for a tap.

### Results

Not run yet: the real-phone test is planned for when the location build is
finished. Record each run here, one row per phone, build and case, with the
`locate now:` lines of any case that didn't locate without a tap.

| Phone | Build | Case | Located without a tap | Seconds | Silent | Notes |
| --- | --- | --- | --- | --- | --- | --- |

## Changing the values

Every value is in one place:
[`LocationTuning.kt`](../../apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/location/phone/LocationTuning.kt).
Change it there, then update the [Modes table](android.md#modes) and the
other numbers in [android.md](android.md) to match, and measure again.
