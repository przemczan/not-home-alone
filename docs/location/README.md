# Location

The Location module: members share where they are, so a Parent sees where
the kids are on a map in the web app and the Android app, with every location
kept on the family's own server.

- [spec.md](spec.md): the goal, what other apps do, what the module contract and earlier decisions already fix, and what is not decided yet.

## Decisions

- [0001](decisions/0001-family-map-and-who-shares.md): One family map; Children share with every Parent, Parents choose for themselves.
- [0002](decisions/0002-child-control-and-consent.md): A Parent hands a Child control of their own location; the family is told.

## Research

- [research/other-apps-features.md](research/other-apps-features.md): what ten family-location and self-hosted tracking apps offer, compared, and which features are worth having.
- [research/location-apps-hosted.md](research/location-apps-hosted.md): notes with sources on Life360, Google Family Link and Find Hub, Apple Find My, FamilyWall, familyhub.pl and Glympse.
- [research/location-apps-self-hosted.md](research/location-apps-self-hosted.md): notes with sources on OwnTracks, Traccar and Nextcloud PhoneTrack.
- [research/sharing-and-consent.md](research/sharing-and-consent.md): who shares with whom in Family Link, Apple, Life360, FamilyWall and Snapchat, how they treat teens, the GDPR Art. 8 and Polish legal frame in summary, and four sharing options mapped onto Parent and Child.
- [research/android-background-location.md](research/android-background-location.md): how the Android app shares location in the background in the `play` and `fdroid` builds: permissions and Android 17, Google Play's background location policy, the fused provider against `LocationManager`, places without Play services, Doze, Battery Saver and phone makers' battery savers, update intervals, how OwnTracks and Traccar Client do it, offline sending and "locate now" by push, with a recommended approach.
- [research/maps-and-geocoding.md](research/maps-and-geocoding.md): how the web app and the Android app show a map and name places without sending family locations to a third party: what a tile request gives away, OpenStreetMap's tile and Nominatim policies, MapTiler, Stadia, Thunderforest and OpenFreeMap, self-hosted Protomaps PMTiles with measured region sizes and how they fit the server and backups, MapLibre GL JS against Leaflet, MapLibre Compose against osmdroid, reverse geocoding options, licences and attribution, with a recommended approach.

## Links

- [Docs index](../README.md)
- [Geolocation](/work/initiatives/8c727aea-01c5-46c0-b4f5-b1b780f6c959): the Initiative that researches, decides, designs and builds this module.
- [product 0012](../product/decisions/0012-later-modules.md): Location planned as a later module.
- [familyhub.pl overview](../product/research/familyhub-overview.md#features-outside-the-initial-five): familyhub.pl's Location module.
- [Other apps compared](../product/research/other-apps-comparison.md#possible-new-modules): location as a candidate new module.
- [modules](../modules/README.md): the module contract.
- [accounts-and-access](../accounts-and-access/README.md): roles, module permissions and what a Parent may do for a Child.
- [mobile-app](../mobile-app/README.md): the Android app, its `play` and `fdroid` flavors.

## Open questions

- What the first version includes: the live map, places with arrive and leave alerts, history, battery level, check-ins, SOS, and the module's role defaults and contract parts. Answered by [Grilling: Location features for the first version](/tasks/c249b8d6-dd44-4bbd-8b6e-65f26d5ff42c), from [Research: features of family location apps](/tasks/c4bb14e3-55de-448d-a9ab-f3a4737e01e3). (Grilling)
- Android background location: how the app shares in the background on Android 8.0 and newer, in both the Play build and the F-Droid build without Google libraries, what Play's background location policy asks, and what it costs in battery. Answered by [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e), from [Research: background location in the Android app (Play and F-Droid)](/tasks/938badc7-18d1-4f6f-a4ca-b499587fcdc8). (Research)
- Maps for a self-hosted instance: where the web app and the Android app get map tiles and address search without sending locations to a third party, and what that costs the family's server. Answered by [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e), from [Research: maps for a self-hosted instance (web and Android)](/tasks/691f31f5-b8c0-4301-9c34-ab77d88cca60). (Research)
- Storage and retention: how often positions are stored, how long they are kept, who may delete them, whether backups keep them, and how positions taken offline reach the server. Answered by [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). (Task)

The answers come together in [Location: complete spec and build plan](/tasks/5b201a92-bcdd-461e-86bd-896a35b4b139), and the screens in [Location: screen design for the web app and the Android app](/tasks/8a8b518b-4d24-4fe4-b709-263c0befcbd8).

## Answered questions

- Who shares with whom: only Children with Parents, every member with every member, or a choice per member? (Grilling)
  **Answered:** one family map; a Child shares with every Parent until handed control, and each Parent chooses whom they share with, in [0001](decisions/0001-family-map-and-who-shares.md), by [Grilling: who shares with whom, and consent for older children](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).
- Consent and control for older children: may a Child pause or stop sharing, from what age or by whose choice, and does a Parent see that they did? (Grilling)
  **Answered:** a Parent hands control to each Child with a per-Child setting, at no set age; before that the Child can't pause, and after it Parents see "Paused" or "Not sharing", in [0002](decisions/0002-child-control-and-consent.md), by the same Grilling.

## Handed to the build

None yet.
