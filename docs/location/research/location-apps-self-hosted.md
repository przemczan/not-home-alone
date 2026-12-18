# Self-hosted location apps: notes

What OwnTracks, Traccar and Nextcloud PhoneTrack offer, each fact with its
source, and how each one shapes the work on a family's own server. As seen on
2026-12-18; compared in [other-apps-features.md](other-apps-features.md).

## How this was gathered

- Sources are the projects' own docs, repositories and F-Droid listings, as
  quoted in search results; two Traccar facts rest on its official forum
  and are marked so.
- "Not found" means the sources read don't say; it is not proof the app lacks
  the feature.

## OwnTracks

- **Map and who sees whom:** "friends" are whoever the server lets a phone
  see: with MQTT the broker's access rules decide, and the quick setup lets
  every user see every other ([quick setup][ot-quick]); over HTTP the
  Recorder must hand friends back, which the docs call tedious
  ([HTTP][ot-http]). A "card" gives each friend a name and a photo
  ([cards][ot-card]).
- **Updates:** Android has four modes: Significant (the default, by time and
  distance, 500 m by default), Move (a fix every 10 seconds), Manual and Quiet
  ([Android][ot-android], [location][ot-location]). A `reportLocation`
  command asks a phone for its location now; Manual mode ignores it
  ([regions][ot-waypoints]).
- **Manual share:** in Manual mode the phone sends only when the user taps;
  "Tours" share with people outside OwnTracks, on iOS only
  ([location][ot-location], [tours][ot-tours]).
- **Places:** circular regions set on the phone, which watches them itself
  and sends an enter or leave event; still sent in Manual mode, not in Quiet
  ([regions][ot-waypoints]). The Recorder can hand a family's shared regions
  to each phone ([regions guide][ot-wp-guide]).
- **History:** the Recorder keeps every position in monthly files per user and
  device until deleted by hand; no retention setting found
  ([Recorder][ot-recorder], [storage][ot-store]).
- **Battery and status:** each position carries battery percentage, charging
  state, connection (Wi-Fi, mobile, offline) and accuracy in metres
  ([JSON][ot-json]).
- **Precision:** a power setting from GPS to passive, and a filter that drops
  fixes less accurate than a set number of metres ([JSON][ot-json]); no coarse
  sharing.
- **Pause:** switch to Manual mode; Quiet also stops region events
  ([FAQ][ot-faq]).
- **Notifications:** events travel as messages; no push notifications found.
- **Licence:** the Android app is EPL-1.0, in a Google Play build and an
  `oss` build without Google services, the one on F-Droid
  ([Android repo][ot-repo], [F-Droid][ot-fdroid]); the Recorder is GPL.
- SOS, crash and driving: not found.

## Traccar

- **Who sees whom:** administrators, managers and users; a user sees only the
  devices linked to them ([users][tc-users]).
- **Updates:** Traccar Client sends by time, distance and angle, buffers
  positions while offline, and has High, Medium and Low accuracy
  ([client strings][tc-client]). On-demand request: not found.
- **Manual share:** a read-only account or an expiring token
  ([users][tc-users]); share links valid for 7 days by default, per the forum
  ([forum: links][tc-forum-link]).
- **Places:** geofences linked to a device or group; the server, not the
  phone, raises enter and exit events as positions arrive, optionally only
  within a calendar ([geofences][tc-geofences], [events][tc-events]).
- **History:** reports for routes, trips, stops, events and geofence visits
  ([reports][tc-reports]); no built-in retention, old positions are cleaned by
  a script, per the forum ([forum: cleanup][tc-forum-clean]).
- **Safety and driving:** an "overspeed" event from a speed limit, SOS as an
  alarm from devices that send one, trips and stops in reports
  ([events][tc-events], [configuration][tc-config]). Crash: not found.
- **Notifications:** by web, email, SMS or Firebase push, each linked to
  devices ([events][tc-events], [configuration][tc-config]).
- **Licence:** Apache-2.0; the client no longer needs Google Play services
  ([server][tc-repo], [client SDK][tc-sdk]); no official F-Droid listing
  found.
- Battery shown, precision levels and pause: not found.

## Nextcloud PhoneTrack

- **Who sees whom:** "sessions" hold devices; a session is private by default
  and can be shared with Nextcloud users, or by a read-only public link, also
  filtered to one device ([repo][pt-repo], [user docs][pt-doc],
  [releases][pt-releases]).
- **Updates:** each Android log job sets a minimum time, distance and
  accuracy, with a "significant motion" mode; positions taken offline are sent
  when the phone is back online ([Android docs][pt-android],
  [F-Droid][pt-fdroid]).
- **Places:** square geofences per device, checked on the server as positions
  arrive, alerting on enter or leave; proximity alerts when two devices come
  closer than, or move farther than, a set distance ([user docs][pt-doc]).
- **History:** per session, automatic purge daily, weekly or monthly, and a
  point quota that blocks logging or drops the oldest point
  ([user docs][pt-doc]).
- **Battery and status:** each position may carry battery, accuracy,
  satellites, speed, bearing and altitude ([user docs][pt-doc]).
- **Notifications:** by email (when Nextcloud's mail is set up) and
  Nextcloud notifications ([user docs][pt-doc], [releases][pt-releases]).
- **Licence:** the Nextcloud app is AGPL-3.0, the Android app GPL-3.0 and on
  F-Droid ([releases][pt-releases], [F-Droid][pt-fdroid]).
- Check-ins, SOS, crash, precision levels and pause: not found.

## What they show for NotHomeAlone

- **Two places to check places:** OwnTracks lets the phone watch regions,
  which saves battery but needs the regions sent to every phone. Traccar and
  PhoneTrack check them on the server, which works with any phone but only
  as often as positions arrive. Which one fits is for the
  [technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e).
- **Retention is a setting:** PhoneTrack purges on a schedule; OwnTracks and
  Traccar leave cleanup to the person running the server, which a family
  wouldn't do.
- **None is a family app:** they share raw positions between devices or
  accounts, with no Parent and Child, no consent and no pause anyone sees.

## Sources

[ot-quick]: https://owntracks.org/booklet/guide/quicksetup/
[ot-http]: https://owntracks.org/booklet/tech/http/
[ot-card]: https://owntracks.org/booklet/features/card/
[ot-android]: https://owntracks.org/booklet/features/android/
[ot-location]: https://owntracks.org/booklet/features/location/
[ot-waypoints]: https://owntracks.org/booklet/features/waypoints/
[ot-wp-guide]: https://owntracks.org/booklet/guide/waypoints/
[ot-tours]: https://owntracks.org/booklet/features/tours/
[ot-recorder]: https://github.com/owntracks/recorder
[ot-store]: https://github.com/owntracks/recorder/blob/master/doc/STORE.md
[ot-json]: https://owntracks.org/booklet/tech/json/
[ot-faq]: https://owntracks.org/booklet/faq/
[ot-repo]: https://github.com/owntracks/android
[ot-fdroid]: https://f-droid.org/packages/org.owntracks.android/
[tc-users]: https://www.traccar.org/user-management/
[tc-client]: https://github.com/traccar/traccar-client-android/blob/master/app/src/main/res/values/strings.xml
[tc-forum-link]: https://www.traccar.org/forums/topic/can-i-have-a-temporary-link-to-show-a-device/
[tc-geofences]: https://www.traccar.org/geofences/
[tc-events]: https://www.traccar.org/events/
[tc-reports]: https://www.traccar.org/reports/
[tc-forum-clean]: https://www.traccar.org/forums/topic/nb-databasehistorydays-database-cleanup-removed/
[tc-config]: https://www.traccar.org/configuration-file/
[tc-repo]: https://github.com/traccar/traccar
[tc-sdk]: https://www.traccar.org/blog/traccar-client-sdk/
[pt-repo]: https://github.com/julien-nc/phonetrack
[pt-doc]: https://github.com/julien-nc/phonetrack/blob/main/doc/user.md
[pt-releases]: https://apps.nextcloud.com/apps/phonetrack/releases
[pt-android]: https://gitlab.com/eneiluj/phonetrack-android/-/wikis/userdoc
[pt-fdroid]: https://f-droid.org/en/packages/net.eneiluj.nextcloud.phonetrack/
