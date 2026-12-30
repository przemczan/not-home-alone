# 0038: Sharing this phone's location on iOS

An iPhone takes positions with Core Location's standard updates while it moves,
and lets iOS suspend the app while it rests. A region around where it rests, and
significant location changes, wake the app when the member leaves.

- **Status:** agreed, 2026-12-27, in [Sharing this phone's location on iOS](/tasks/5b38601f-b716-45b2-b5c4-507a2e51170a). [Amended](#amendment-2026-12-29-sending-for-connections) 2026-12-29. Partly replaced by [location 0012](../../location/decisions/0012-one-location-switch.md), 2026-12-30, which is built ([what it replaces](#what-location-0012-replaces)).

## Context

- Android shares from a `location` foreground service that runs all the time
  ([Location on Android](../../location/android.md#the-location-service)). iOS has
  no such service: an app in the background is suspended unless location updates
  run, and may be ended at any time.
- The rules stay as on Android: consent, pause, who sees whom, the offline
  queue, and the server's word before anything is sent. They are in `SharingSession`,
  `SharingCheck` and `LocationSharingStarter`, in common code.
- There is no push on iOS ([0033](0033-ios-app.md#not-on-ios)), and the app
  supports iOS 16.
- Since iOS 16.4, developers report that an app using both standard updates and
  significant changes is suspended in the background when it asks for low accuracy or a
  distance filter
  ([Apple's forums](https://developer.apple.com/forums/thread/726945)).

## Decision

**Which service, by mode.**

| Mode   | What runs                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------ |
| Moving | Standard updates, accurate to about 10 m, with no distance filter. The app itself keeps one a minute, at least 50 m apart |
| Live   | The same, one every 10 seconds                                                                                           |
| Still  | No standard updates. A region around the last position and significant changes wake the app; it is suspended between       |

- Significant changes stay on for as long as the member shares, so iOS can start the app
  again after it ended it, or after the phone restarted.
- The app keeps a record that it needs the wake-ups, and goes on sharing at any start that
  finds it. Developers report that iOS doesn't tell an app with scenes that it started it for a location
  ([Apple's forums](https://developer.apple.com/forums/thread/127637)).
- Leaving the region, or a significant change clearly outside it, counts as
  starting to move.
- A resting phone takes one position as it comes to rest, then another when
  something wakes the app and the last is over 15 minutes old. Opening the app
  is one of those times.
- iOS's own pausing of updates is off, as nothing would start them again.

**Permission.**

- While Using is asked first, then Always, each after a screen that explains it.
  Once iOS won't ask again, the step opens the app's page in Settings.
- With While Using alone the phone shares only while the app is open.
- "Sharing may stop" names what is missing: no access, Location Services off, no
  Always, approximate location only, or Background App Refresh off.
- The last two still let the app send, but iOS then doesn't wake it: it watches no
  region for an app with approximate location, and with Background App Refresh
  off it neither starts the app again nor tells it of a region or a significant
  change.

**A pause that ends with the app closed.** The end is kept on the phone, and the
wake-ups stay on until then. Sharing starts again at the first wake-up after the
end, or when the app opens. The app takes no position before the end, unless the
server says the member's own reminders need one.

**Silent at rest.** For the family, 2 hours without a position mean the phone
stopped sending: the position fades, and a Child's Parents are told
([location 0002](../../location/decisions/0002-child-control-and-consent.md#decision)).
A resting iPhone is silent for longer than that every night. So it marks the
position it takes at rest as `silentAtRest`, and after a marked one the wait is
24 hours.

- It marks a position only when iOS will wake the app: Always, precise location,
  Background App Refresh on, and both the region and significant changes watched.
  Without any of them the 2 hours apply, as the phone could leave unnoticed.
- When the member changes one of the first three, the phone takes a new position as
  soon as the app runs, so the mark is right again.
- The position's age is shown as before.

**"Locate now".** It can't reach an iPhone. Whoever asks is told, as today, that
the position updates when the phone next sends. A phone that is sending anyway goes
live when someone watches the map. The set-up steps tell the iPhone's owner this.

## Amendment 2026-12-29: sending for connections

[Integrations 0008](../../integrations/decisions/0008-places-for-connections.md#when-the-phone-sends-for-it)
has an iPhone also send for what connections are told, while the member shares with
nobody. It changes when the phone sends, not how it collects positions:

- **The wake-ups** (significant changes, the region at rest and the record that they
  are needed) stay on for as long as the server says to send for anything: sharing,
  own reminders or connections.
- **In a pause,** the app takes positions before its end only when the server says that
  own reminders or connections need them.
- **`silentAtRest`** counts for connections as well: after a marked position they are
  told where the member is for up to 24 hours, not 2.
- **Without Always,** the phone sends for this only while the app is open, as for
  sharing.

## What location 0012 replaces

From the release with [location 0012](../../location/decisions/0012-one-location-switch.md),
Paused and Off stop every use. In app 0.13.0 and older, and with a server from before it, this
decision holds as written above.

- **In a pause** the app takes no position before the end, for own reminders and
  connections neither. This replaces the last sentence of "A pause that ends with the app
  closed" and "In a pause" in the amendment. The wake-ups still stay on until the end,
  so that location starts again by itself.
- **While Off** the wake-ups and the record that they are needed end, whatever reminders
  or integrations are chosen.
- **While On** they stay on for as long as the server says to send for anything. When
  nothing needs the location, they end.
- **Before iOS's own prompt** the step "Turn on location" comes first, as on Android.
  Location turns on only at Continue.

The rest stays: which service runs in which mode, the permissions and `silentAtRest`.

## The proof

The rules in common code have JVM tests: the steps, what may stop sharing, which
fixes are kept, and going on after a wake-up. `LocationJourney` in the app's UI
tests runs after the map, with positions the Simulator makes up, and asks the
server what arrived. The journey:

- takes both permission steps and answers iOS's questions;
- moves with the app open, then in the background, then while the server can't be
  reached, and finds the way taken offline on the server;
- ends the app, moves, and writes down whether iOS started it again; then opens
  the app and finds that sharing goes on;
- leaves the phone at rest, writes down whether iOS suspended the app, moves, and
  finds the new position;
- pauses, moves, resumes, and finds none of the paused way on the server.

The two outcomes written down are notes in the run's results, as the Simulator may
differ from a phone there. In the run below, iOS started the ended app again and it sent its
position, and iOS didn't suspend the resting app, so waking a suspended one is still to
be tried.

All of it passed in
[the run](https://github.com/przemczan/not-home-alone/actions/runs/52171575798) on 2026-12-27.
It doesn't refuse a permission or choose approximate location; only the JVM tests
cover those.

## Alternatives rejected

- **Standard updates all the time, coarse while resting:** the app would never
  be suspended, so the battery pays day and night, and iOS 16.4 may suspend a
  coarse request anyway.
- **Significant changes alone:** positions come some 500 m apart, too coarse for
  a way on the map or for arriving at a place.
- **Visits:** they come late, and the region and significant changes already say
  when the member leaves.
- **`CLLocationUpdate` and `CLBackgroundActivitySession`:** iOS 17 and newer.
- **Motion and Fitness:** one more permission, and it doesn't wake the app.

## To try later

A wake-up now and then through iOS's background refresh might shorten the silence at
rest. iOS decides when it runs, so it can't replace the mark, and only a real iPhone
can show whether it helps.

## Limits

- **A resting phone's position gets old** on the map until it moves or the app is
  opened, where Android sends one every 15 minutes.
- **A phone that dies, is switched off, loses its permission or has the app swiped
  away while at rest** shows its last place for up to 24 hours, and connections
  such as Home Assistant keep what they were last told of its places for as long.
- **A full day at home without opening the app** can still tell a Child's Parents
  that the location went off.
- **Location switched off, or the permission taken back, while the app is suspended
  or ended** reaches the server only when the app next runs.
- **An app the member swiped away** may not be started again: what Apple's forums
  say differs by service and iOS version
  ([thread 701377](https://developer.apple.com/forums/thread/701377),
  [thread 826964](https://developer.apple.com/forums/thread/826964)). The app
  tells the member not to.
- **After a restart** the phone must be unlocked once before the app can read its
  session.

Only a real iPhone can tell the battery use, the battery level sent with a position,
how well real movement is followed, how soon the app wakes, and whether it starts
again after a restart.
