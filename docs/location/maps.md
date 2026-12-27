# Location maps and place names

Where the web app and the Android app get the map, what an admin sets, and how
places are named without a geocoder, from
[0005](decisions/0005-maps-and-place-names.md). No position is ever sent to a
third party; a hosted map, an admin's opt-in, sees the areas members look at.

## The map file

The default: a Protomaps basemap extract in PMTiles on the family's server.

- **Where:** `<data>/maps/`, in the data folder, not the files folder, which holds only `files/`,
  `files-incoming/` and `backups/`.
- **Out of backups:** snapshots and archives leave `<data>/maps/` out; after a
  restore the admin downloads it again or keeps the old file
  ([installation 0007](../installation/decisions/0007-backups.md)).
- **Counted** in the free space alert
  ([installation 0017](../installation/decisions/0017-free-space-alert.md)).
- **The admin picks the area,** with an admin command and the module's
  Settings screen, each showing the size and the free space before
  downloading:
  - a city or area drawn as a box (about 100 MB);
  - a country at zoom 12 (about 0.5 GB; small streets missing up close);
  - a country at full detail (about 4 GB for Poland);
  - the world at zoom 0–8 added for context (566 MB).
- **The admin command** is `nothomealone map-area`: alone it prints the map
  file in use; with `--country <code>` (zoom 12 unless `--detail full`),
  `--box <west,south,east,north>` (full detail unless `--detail zoom-12`)
  and/or `--world` it prints the size, the build's day, the free space and the
  upload reserve, and with `--yes` downloads it in its own process, printing
  its progress. The server and the command share a lock in `<data>/maps/`, so
  one download runs at a time; the server serves the command's file within a
  second.
- **A download** never leaves less free space than the upload reserve
  ([chat 0003](../chat/decisions/0003-file-size-and-free-space-reserve.md)),
  and runs the free space alert's check once installed. It cuts the newest
  Protomaps build that fits the release's style, or the one build at
  `LOCATION_MAP_SOURCE`, the project's or the family's own copy. The file
  before it keeps serving until the new one is whole and checked; a failure
  shows its reason in the settings, or in the admin command's output for one
  it ran. While the command downloads, the settings show no download, and
  starting one there answers that a download runs.
- **The install downloads no map.** Until there is one, the map screen asks an
  admin to pick an area and tells other members the map isn't set up yet;
  positions and names still show.
- **Refreshing:** the admin downloads again when they wish.
- **Served** at `GET /api/v1/location/tiles/:z/:x/:y`, read with the `pmtiles`
  npm package inside the one Node process, signed in like any route (cookie
  from the web, bearer session from the app), with private caching headers
  ([api.md](api.md#routes)).
- **Style, fonts and sprites** ship with each release from Protomaps'
  `basemaps-assets`, so the map loads nothing from outside the instance and
  the web's CSP stays `'self'`. The same style drives the web and the app.

## A hosted map

In the module's settings an admin may switch the map to:

- **OpenFreeMap**, with no key;
- **MapTiler** or **Stadia Maps**, with the family's own key;
- **Google Maps, in the `play` build's app only;** the web and the `fdroid`
  build keep the map file, or the hosted map chosen alongside.

Switching shows a plain warning: the provider sees which areas members look
at, including where a Child is when a Parent opens their position. The server
adds the provider's origins to the CSP; the provider's attribution and terms
apply. Never `tile.openstreetmap.org`, `vector.openstreetmap.org` or
Nominatim's public server.

## Map libraries

- **Web:** MapLibre GL JS 6, in a chunk loaded only on the map's route; its
  ESM build loads its worker by URL, which fits `worker-src 'self'`.
- **Android, both builds:** MapLibre Compose, pinned to one version, which
  draws with MapLibre Native's engine through its own runtime (the OpenGL
  one), not the MapLibre Native Android SDK. A `FamilyMap` composable in
  common code draws the map; `play` binds a Google Maps version, used only
  when the admin chose Google Maps and the build has a key.
- **iPhone:** the same MapLibre Compose map as Android's, from the same code
  (`shared/src/phoneMain`), on MapLibre Native's Metal engine, which comes
  inside the library. There is no Google Maps: a family that chose it for the
  `play` build sees the map file or the hosted map, as in the `fdroid` build
  ([mobile app 0041](../mobile-app/decisions/0041-family-map-on-ios.md)).

## Place names

- A position inside one of the family's [places](places.md) shows its
  name ("Home", "School").
- Elsewhere, with the map file, the server reads the file's most detailed tile
  under the position (zoom 15 where the area has full detail) and names the
  nearest road and the place it lies in: "near Marszałkowska, Śródmieście". A
  country at zoom 12 may give only the town.
- With a hosted map, or no map file at that spot, only the family's places are
  named.
- No position is ever sent to a geocoder.

## Address search

Adding a place starts with a search
([0005](decisions/0005-maps-and-place-names.md#decision),
[api.md](api.md#routes)):

- **The map file:** the server builds a name index from the file once it is
  installed, in the background, at `<data>/maps/map-<id>.names.sqlite`, out of
  backups as the file is. It reads the file's most detailed tiles: streets,
  towns and districts, named places by kind, and address points with their
  house numbers where the file has zoom 15. An address point takes the nearest
  named road within 60 m as its street. A new map file gets a new index, and
  the old one is deleted. Until the index is ready, a search finds nothing.
- **A hosted map:** MapTiler's or Stadia Maps' search, on the family's key,
  sent only the words and the language. One that can't be reached, or refuses
  the key, answers 502 `address-search-unavailable`; the map file isn't
  searched instead. OpenFreeMap has none, so the map file is searched if there
  is one.
- Letters match with or without accents ("pulawska" finds Puławska); each word
  matches the start of a word of the name, and a number the start of a house
  number. Once one word matches the name, the others may match its district or
  town, so "polna 5 piaseczno" finds the one in Piaseczno.

## Attribution

"© OpenStreetMap" in the corner of every map, linking to
`openstreetmap.org/copyright`, from the tileset's metadata through MapLibre's
attribution control, and a "Map data" entry in About, which also covers
names shown without a map, such as in a notification.

## Prototypes for the build

Each with its fallback ([0005 › For the build](decisions/0005-maps-and-place-names.md#for-the-build)):

- MapLibre Compose sending the session with each tile request. Fallback:
  MapLibre Native Android's map view inside Compose with an `OkHttpClient`
  adding the `Authorization` header. **As built (14.6):** no fallback is
  needed. MapLibre Compose 0.20.0 (pinned to Kotlin 2.4.20 and Compose 1.12)
  draws with its own native runtime (the OpenGL one), and its request
  interceptor adds the `Authorization` header to the style, tile, glyph and
  sprite requests going to the signed-in server, never to a hosted
  provider's.
- Place names from the tiles on a few real positions. Fallback: only the
  family's places are named. **As built (14.3):** it works. The nearest named
  road within 100 m comes from the zoom 15 tile, and the area from the zoom 12
  tile: the nearest neighbourhood within 1.5 km, else the town within 3 km. On
  build 20261219, Warsaw's Marszałkowska gave "Rondo Romana Dmowskiego,
  Centrum", and a village gave only its name. A file with only the world at
  zoom 0–8 names nothing there, so the fallback applies.
- Merging the world at zoom 0–8 with a full-detail country. Fallback: two
  PMTiles sources in the style, one over the other. **As built:** no fallback
  is needed. The server cuts the file itself, so the world and the region are
  one set of boxes written into one file.
- Where the extract comes from: ask Protomaps whether many instances may
  extract from `build.protomaps.com`. Fallback: the project keeps its own
  copy of a build. **As built:** the server reads the newest build listed at
  `build-metadata.protomaps.dev` whose tileset schema (4) fits the pinned
  `@protomaps/basemaps` 5 style. `LOCATION_MAP_SOURCE` points it at a copy of
  our own. No `pmtiles` binary ships: the server reads the build by range
  requests with the `pmtiles` npm package and writes PMTiles v3 itself. **Open,
  for the user:** asking Protomaps whether many instances may extract from
  `build.protomaps.com`. If they say no, the default source changes and the
  code stays as it is.
- Google Maps in the `play` build: the API key and its Google Cloud project,
  and whether the SDK reads a key set at run time. **As built (14.6):** it
  doesn't. The SDK reads its key only from the manifest, so a family can't
  set one at run time. The publisher's key is the build-time Gradle property
  `nha.googleMapsApiKey` of the `play` build; with it empty, the Play app
  draws MapLibre even when the admin chose Google Maps. **Open, for the
  user:** creating the key in a Google Cloud project, restricted to the
  Android app `com.notnullsoft.nothomealone` and the release signing
  certificates.
