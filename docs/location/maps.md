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
- **Android, both builds:** MapLibre Compose, pinned to one version, on
  MapLibre Native Android. A `FamilyMap` composable in common code draws the
  map; `play` binds a Google Maps version, used only when the admin chose
  Google Maps.

## Place names

- A position inside one of the family's [places](places.md) shows its
  name ("Home", "School").
- Elsewhere, with the map file, the server reads the file's most detailed tile
  under the position (zoom 15 where the area has full detail) and names the
  nearest road and the place it lies in: "near Marszałkowska, Śródmieście". A
  country at zoom 12 may give only the town.
- With a hosted map, or no map file at that spot, only the family's places are
  named.
- A place is added by dropping a pin; address search is later.
- No position is ever sent to a geocoder.

## Attribution

"© OpenStreetMap" in the corner of every map, linking to
`openstreetmap.org/copyright`, from the tileset's metadata through MapLibre's
attribution control, and a "Data licences" entry in About, which also covers
names shown without a map, such as in a notification.

## Prototypes for the build

Each with its fallback ([0005 › For the build](decisions/0005-maps-and-place-names.md#for-the-build)):

- MapLibre Compose sending the session with each tile request. Fallback:
  MapLibre Native Android's map view inside Compose with an `OkHttpClient`
  adding the `Authorization` header.
- Place names from the tiles on a few real positions. Fallback: only the
  family's places are named.
- Merging the world at zoom 0–8 with a full-detail country. Fallback: two
  PMTiles sources in the style, one over the other.
- Where the extract comes from: ask Protomaps whether many instances may
  extract from `build.protomaps.com`. Fallback: the project keeps its own
  copy of a build. Whether the `pmtiles` binary is bundled or fetched, as
  ffmpeg is ([installation 0023](../installation/decisions/0023-bundled-ffmpeg.md)),
  is decided then.
- Google Maps in the `play` build: the API key and its Google Cloud project,
  and whether the SDK reads a key set at run time.
