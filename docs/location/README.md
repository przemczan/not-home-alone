# Location

The Location module: members share where they are, so a Parent sees where
the kids are on a map in the web app and the mobile app, with every location
kept on the family's own server.

**Built** by the Initiative
[Location: build](/work/initiatives/c78bbd61-7979-482a-9343-4b1d3722ee2d), as
[build plan part 14](../build-plan.md#14-location). What is left for after
the feature is live is under [Handed to the build](#handed-to-the-build).

- [spec.md](spec.md): the goal, the module contract, permissions and role defaults, who sees whom, the features, places and alerts, the Today card, notifications, settings, and what comes later.
- [places.md](places.md): the family's places, who adds and deletes them, their icons, address search when adding one, the arrive and leave alerts each member picks, how the server checks them, search, the link target, and links with Chat and Calendar.
- [reminders.md](reminders.md): a member's own reminders for when they, or someone who shares with them, arrive at or leave a place.
- [data.md](data.md): the tables, how long history is kept, who deletes it, a removed member, a switched-off module, and backups.
- [api.md](api.md): the routes with who may call them, their requests, answers and errors, the live-update events, watching and "locate now".
- [maps.md](maps.md): the map file and its area, the hosted map, the map libraries, place names without a geocoder, address search, attribution, and the map prototypes.
- [android.md](android.md): the location source per flavor, the location service, what it runs for, its modes, the permission steps, the offline queue, "locate now" on the phone, and what is measured on real phones.
- [play-submission.md](play-submission.md): what the `play` build needs for Google Play to accept background location: the declarations' texts, the disclosure screen checked against Play's rules, the video script, the privacy policy and the store listing, and the monitoring-app rules checked against 0001.

## Design

- [mobile-app/design/new-design.html](../mobile-app/design/new-design.html): the Android app's Location screens as they are now ([on the phone](spec.md#on-the-phone)). The three below came before it, and still hold for the web.
- [design/location.html](design/location.html): the Location screens for the web app and the Android app, in light and dark: the family map and location card, every member state, sharing for a member, a Parent and a Child, places and alerts, check-ins, the Android permission steps and notifications, and what the design assumed where the spec is silent. One self-contained file that opens offline.
- [design/location-fixes.html](design/location-fixes.html): what changed after first use. The Android map's sheet has three stops and Check in moves into its head; you show on the map as a dot with your own card; Location always opens on Map from More; the map switches when an admin changes its source; and the web map says when it couldn't load. It replaces assumptions 2 and 14 of location.html.
- [design/redesign.html](design/redesign.html): the redesign of the Android Location screen: why today's screen confuses, the words and rules every variant shares (Family and You, one On / Paused / Off control, one "Who sees you" list, one person card), the chosen variant, B · One map, with adding a place by searching an address or place, and the variants not chosen, A · Clear tabs and C · Who's where, with the comparison and open questions.
- [design/reminders.html](design/reminders.html): reminders at a place for the web app and the Android app, in light and dark: the list, the form, starting from a task or a list, the offer to use your location for your own reminders only, pausing, the notifications, every case where one can't work, and what to confirm. One self-contained file that opens offline.
- [design/one-switch.html](design/one-switch.html): **Decided, not built yet.** The screens of decision 0012 for the web app and the mobile app, in light and dark, English and Polish: On, Paused and Off, turning on with the disclosure, pausing and turning off, who sees you with integrations, choosing a use while Off or Paused, a Child without control, and the notices after the update. It starts with a working phone and 14 numbered choices.

## Decisions

- [0001](decisions/0001-family-map-and-who-shares.md): One family map; Children share with every Parent, Parents choose for themselves.
- [0002](decisions/0002-child-control-and-consent.md): A Parent hands a Child control of their own location; the family is told.
- [0003](decisions/0003-android-collection.md): A location service per flavor, adaptive modes and a permission flow in steps.
- [0004](decisions/0004-sending-and-offline-queue.md): Positions wait in a Room queue and are sent in batches.
- [0005](decisions/0005-maps-and-place-names.md): A map file on the family's server by default, MapLibre in both apps, place names without a geocoder, address search when adding a place.
- [0006](decisions/0006-storage-and-retention.md): Positions in two tables, 7 days of history by default, in backups.
- [0007](decisions/0007-live-position-and-locate-now.md): Positions reach open maps as live events; "locate now" is a push the app acts on.
- [0008](decisions/0008-first-version-and-later.md): The first version: map with battery, places, history, share for a while and check-ins; role defaults and contract parts.
- [0009](decisions/0009-places-and-alerts.md): Places are the family's; each member picks their arrive and leave alerts.
- [0010](decisions/0010-who-is-moving.md): The phone says whether it moves, beside the mode; the map never guesses it.
- [0011](decisions/0011-reminders-at-a-place.md): A member's own reminders at a place, with a consent of their own beside sharing. **Built**; 0012 replaces that consent.
- [0012](decisions/0012-one-location-switch.md): One switch, On, Paused or Off, decides every use of a member's location; people, own reminders and integrations are chosen under it. Replaces parts of 0011, integrations 0008 and mobile app 0038. **Built on the server and in the web app**, not yet in the mobile app.
- [Integrations 0008](../integrations/decisions/0008-places-for-connections.md): Connections learn which ticked places a member is at, and the phone sends for it without sharing. Amends 0011. **Built**, and partly replaced by 0012.

## Research

- [research/other-apps-features.md](research/other-apps-features.md): what ten family-location and self-hosted tracking apps offer, compared, and which features are worth having.
- [research/location-apps-hosted.md](research/location-apps-hosted.md): notes with sources on Life360, Google Family Link and Find Hub, Apple Find My, FamilyWall, familyhub.pl and Glympse.
- [research/location-apps-self-hosted.md](research/location-apps-self-hosted.md): notes with sources on OwnTracks, Traccar and Nextcloud PhoneTrack.
- [research/sharing-and-consent.md](research/sharing-and-consent.md): who shares with whom in Family Link, Apple, Life360, FamilyWall and Snapchat, how they treat teens, the GDPR Art. 8 and Polish legal frame in summary, and four sharing options mapped onto Parent and Child.
- [research/android-background-location.md](research/android-background-location.md): how the Android app shares location in the background in the `play` and `fdroid` builds: permissions and Android 17, Google Play's background location policy, the fused provider against `LocationManager`, places without Play services, Doze, Battery Saver and phone makers' battery savers, update intervals, how OwnTracks and Traccar Client do it, offline sending and "locate now" by push, with a recommended approach.
- [research/maps-and-geocoding.md](research/maps-and-geocoding.md): how the web app and the Android app show a map and name places without sending family locations to a third party: what a tile request gives away, OpenStreetMap's tile and Nominatim policies, MapTiler, Stadia, Thunderforest and OpenFreeMap, self-hosted Protomaps PMTiles with measured region sizes and how they fit the server and backups, MapLibre GL JS against Leaflet, MapLibre Compose against osmdroid, reverse geocoding options, licences and attribution, with a recommended approach.

## Links

- [Docs index](../README.md)
- [Location: build](/work/initiatives/c78bbd61-7979-482a-9343-4b1d3722ee2d): the Initiative that built this module.
- [Geolocation](/work/initiatives/8c727aea-01c5-46c0-b4f5-b1b780f6c959): the earlier Initiative that researched, decided, specified and designed this module.
- [product 0012](../product/decisions/0012-later-modules.md): Location planned as a later module.
- [familyhub.pl overview](../product/research/familyhub-overview.md#features-outside-the-initial-five): familyhub.pl's Location module.
- [Other apps compared](../product/research/other-apps-comparison.md#possible-new-modules): location as a candidate new module.
- [modules](../modules/README.md): the module contract.
- [accounts-and-access](../accounts-and-access/README.md): roles, module permissions and what a Parent may do for a Child.
- [mobile-app](../mobile-app/README.md): the Android app, its `play` and `fdroid` flavors, and the iPhone app.

## Open questions

None for the spec. What the design assumed where the spec is silent, the check-in texts among it, is listed at the end of [design/location.html](design/location.html#a-gaps), from [Location: screen design for the web app and the Android app](/tasks/8a8b518b-4d24-4fe4-b709-263c0befcbd8).

## Later

Each needs its own decision first; the list is in [spec.md › Later and never](spec.md#later-and-never).

## Answered questions

- Who shares with whom: only Children with Parents, every member with every member, or a choice per member? (Grilling)
  **Answered:** one family map; a Child shares with every Parent until handed control, and each Parent chooses whom they share with, in [0001](decisions/0001-family-map-and-who-shares.md), by [Grilling: who shares with whom, and consent for older children](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).
- Consent and control for older children: may a Child pause or stop sharing, from what age or by whose choice, and does a Parent see that they did? (Grilling)
  **Answered:** a Parent hands control to each Child with a per-Child setting, at no set age; before that the Child can't pause, and after it Parents see "Paused" or "Not sharing", in [0002](decisions/0002-child-control-and-consent.md), by the same Grilling.
- Android background location: how the app shares in the background on Android 8.0 and newer, in both the Play build and the F-Droid build without Google libraries, what Play's background location policy asks, and what it costs in battery. (Research)
  **Answered:** a `location` foreground service with the fused provider in `play` and `LocationManager` in `fdroid`, still, moving and live modes, and a permission flow in steps, in [0003](decisions/0003-android-collection.md); positions queued in Room and sent in batches, in [0004](decisions/0004-sending-and-offline-queue.md), by [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e).
- Maps for a self-hosted instance: where the web app and the Android app get map tiles and address search without sending locations to a third party, and what that costs the family's server. (Research)
  **Answered:** a Protomaps map file on the family's server by default, its area picked by an admin and kept out of backups, a hosted map as an opt-in, MapLibre in both apps, and place names from the family's places and the map file, in [0005](decisions/0005-maps-and-place-names.md), by the same Task.
- Storage and retention: how often positions are stored, how long they are kept, who may delete them, whether backups keep them, and how positions taken offline reach the server. (Task)
  **Answered:** history kept 7 days by default, set by an admin from none to 30 days, deleted by the member or by a Parent for a Child without control, and included in backups, in [0006](decisions/0006-storage-and-retention.md); offline positions in [0004](decisions/0004-sending-and-offline-queue.md); live position and "locate now" in [0007](decisions/0007-live-position-and-locate-now.md), by the same Task.
- What the first version includes: the live map, places with arrive and leave alerts, history, battery level, check-ins, SOS, and the module's role defaults and contract parts. (Grilling)
  **Answered:** the map with battery level, places with arrive and leave alerts, history of the times someone shared with you, "Share my location for a while" and check-ins; SOS, precision levels and other extras later; driving reports and public links never; edit for both roles, a Today card, places in search and as link targets, and no required module, in [0008](decisions/0008-first-version-and-later.md) and [0009](decisions/0009-places-and-alerts.md), by [Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c), from [Research: features of family location apps](/tasks/c4bb14e3-55de-448d-a9ab-f3a4737e01e3).
- The gaps the ADRs left for the build: how long without a position counts as a Child's location going off, a place's radius, whether a Child without control shares with other Children before choosing, and whom a Child shares with when handed control. (Grilling)
  **Answered:** 2 hours, added to [0002](decisions/0002-child-control-and-consent.md#decision); set per place, 150 m by default, 50 m to 1 km, added to [0009](decisions/0009-places-and-alerts.md#decision); no, off until chosen, added to [0001](decisions/0001-family-map-and-who-shares.md#decision); every Parent, as before, until the Child changes it, added to 0002; by [Location: complete spec and build plan](/tasks/5b201a92-bcdd-461e-86bd-896a35b4b139).

## Handed to the build

- Prototypes with their fallbacks: MapLibre Compose sending the session with tile requests, place names from the tiles, merging the world map with a country, and where the map extract comes from ([0005](decisions/0005-maps-and-place-names.md#for-the-build)).
  **Settled** in [14.3 Location: map file and map settings on the server](/tasks/7370de2f-4613-4fbe-9ce3-11c1784ad640) and [14.6 Location on Android: map and permission onboarding](/tasks/b9555002-675d-496b-a02d-5ee8578edda2): each prototype works without its fallback, as [maps.md › Prototypes for the build](maps.md#prototypes-for-the-build) says, except that a map file with only the world names only the family's places. Still open, for the user: asking Protomaps whether many instances may extract from `build.protomaps.com`.
- Battery and fix quality per mode measured on real phones ([0003](decisions/0003-android-collection.md#for-the-build)).
  **Moved out of the build**, to after the feature is live, in [Location on Android: measure battery and fix quality on real phones, and tune](/tasks/8a6c7ad2-0cf9-43e6-b663-abd171956b04). The [Modes table](android.md#modes) holds the starting values, not yet measured; the steps are in [measuring.md](measuring.md).
- The Play submission ([0003](decisions/0003-android-collection.md#for-the-build)).
  **Settled** in [14.10 Location: Play submission for background location](/tasks/85d59dd8-16d3-446d-b015-6c7f008e82d0): everything Play asks for is in [play-submission.md](play-submission.md), and the user submits it in the Play Console.
- The "locate now" push paths tested on real phones ([0007](decisions/0007-live-position-and-locate-now.md#for-the-build)).
  **Steps written** in [Location: test "locate now" push on real phones](/tasks/7c53cee5-2a07-4472-88b3-14fb4e8e1537), in [measuring.md › Testing "locate now"](measuring.md#testing-locate-now). The user runs them after the feature is live and records the results there.
