# 0005: A map file on the family's server by default, MapLibre in both apps, place names without a geocoder

By default the map comes from a Protomaps PMTiles file on the family's own
server, served behind sign-in. An admin picks its area and may switch to a
hosted map instead, with a warning. Both apps draw it with MapLibre. Places
are named from the family's own places and from the map file; no geocoder is
asked with a position. Adding a place starts with an address search, on the
map file or, with a hosted map, the provider's own search, sent only the
words typed.

- **Status:** Amended 2026-12-21 (address search when adding a place moves from later into the first version; see [Amendment](#amendment-2026-12-21-address-search)). Agreed, 2026-12-19, with the user, in [Location: technical approach – Android tracking, maps, storage and retention](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). The user chose the self-hosted default with hosted maps and Google Maps as an admin's opt-in, the map areas, and the map file out of backups; the rest is settled from the research.

## Context

- Whoever serves the tiles sees the area a member looks at; when a Parent
  opens a Child's position, that is where the Child is, to a few hundred
  metres. Only tiles and names served by the family's server send no
  location to anyone
  ([maps research](../research/maps-and-geocoding.md#what-a-map-request-gives-away)).
  The spec keeps locations on the family's server
  ([spec](../spec.md#goal)).
- Hosted services need a key the family makes, except OpenFreeMap; OSM's own
  tile servers and Nominatim's public server don't fit an app like this
  ([hosted services](../research/maps-and-geocoding.md#hosted-tile-services),
  [Nominatim](../research/maps-and-geocoding.md#nominatim-osmfs-public-server)).
- A Protomaps extract measured about 110 MB for a city, 0.5 GB for a country
  at zoom 12, 4.1 GB for Poland at full detail and 566 MB for the world at
  zoom 0–8; the `pmtiles` npm package reads it inside the one Node process
  ([sizes](../research/maps-and-geocoding.md#sizes-measured),
  [how it fits](../research/maps-and-geocoding.md#how-it-fits-the-server),
  [architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).
- Backups hard-link `<data>/files/` and copy 7 archives off the server
  ([installation 0007](../../installation/decisions/0007-backups.md)); the
  free space alert watches the disk
  ([installation 0017](../../installation/decisions/0017-free-space-alert.md)).
- Google libraries, Maps included, may be only in the `play` flavor
  ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).

## Decision

**The map file, by default.**

- **What:** a Protomaps basemap extract in PMTiles, in `<data>/maps/`, beside
  `<data>/files/` in the same data volume.
- **Out of backups:** snapshots and archives leave `<data>/maps/` out; it is
  not family data and can be downloaded again at any time. After a restore
  the admin downloads it again, or keeps the old file.
- **Counted** in the free space alert.
- **The admin picks the area,** with an admin command and a Settings screen,
  each showing the size and the free space before downloading:
  - a city or area drawn as a box (about 100 MB);
  - a country at zoom 12 (about 0.5 GB; small streets missing up close);
  - a country at full detail (about 4 GB for Poland);
  - the world at zoom 0–8 added for context (566 MB).
- **The install downloads no map.** Until there is one, the map screen asks an
  admin to pick an area, and tells other members the map isn't set up yet;
  positions and names still show.
- **Refreshing:** the admin downloads again when they wish; a few times a year
  is enough for a family map.
- **Served** at `/api/v1/location/tiles/{z}/{x}/{y}`, read from the file with
  the `pmtiles` package, signed in like any route (cookie from the web, bearer
  session from the app), with private caching headers.
- **The style, fonts and sprites ship with each release** from Protomaps'
  `basemaps-assets`, so the map loads nothing from outside the instance and
  the web's CSP stays `'self'`.

**A hosted map, as an admin's opt-in.**

- In the module's settings an admin may switch the map to:
  - **OpenFreeMap**, with no key;
  - **MapTiler** or **Stadia Maps**, with the family's own key;
  - **Google Maps, in the Play build's app only.** The web and the F-Droid
    build keep the family's map file, or the hosted map chosen alongside.
- Switching shows a plain warning: the provider then sees which areas members
  look at, including where a Child is when a Parent opens their position.
- With a hosted map the server adds the provider's origins to the CSP, and
  the provider's own attribution and terms apply.
- Never `tile.openstreetmap.org`, `vector.openstreetmap.org` or Nominatim's
  public server.

**Map libraries.**

- **Web:** MapLibre GL JS 6, in a chunk loaded only on the map's route. Its
  ESM build loads its worker by URL, which fits `worker-src 'self'`.
- **Android, both builds:** MapLibre Compose, pinned to one version, on
  MapLibre Native Android, which has no Google code. A `FamilyMap` composable
  in common code draws the map; the `play` flavor binds a Google Maps
  version, used only when the admin chose Google Maps.
- **The same style file** drives the web and the app.

**Place names without a geocoder.**

- A position inside one of the family's own places shows its name ("Home",
  "School"), if the first version has places.
- Elsewhere, with the map file, the server reads the file's most detailed
  tile under the position (zoom 15 where the area has full detail) and names
  the nearest road and the place it lies in: "near Marszałkowska,
  Śródmieście". A country at zoom 12 holds fewer names, so the name may be
  only the town.
- With a hosted map, or no map file at that spot, only the family's places
  are named; the map shows the rest.
- No position is ever sent to a geocoder.

**Attribution.** "© OpenStreetMap" in the corner of every map, linking to
`openstreetmap.org/copyright`, from the tileset's metadata through MapLibre's
attribution control, and a "Data licences" entry in About, which also covers
names shown without a map, such as in a notification
([licences](../research/maps-and-geocoding.md#licences-and-attribution)).

## Reasons

- The map file sends no family location to anyone, needs no key and no
  provider's terms, and works when the internet is down.
- A family on a small disk, or one that prefers Google's map, can still
  choose, knowing what it gives away.
- Leaving the map file out of backups keeps gigabytes of public data out of
  every archive.
- A `z/x/y` endpoint works with every client, caches normally and checks the
  sign-in per tile.
- MapLibre draws the same vector tiles and style on the web and in both
  builds; MapLibre Compose works in common code, so a later iOS app reuses it.
- Names from the tiles need nothing new on the server; Photon or Nominatim
  would be a second, large service.

## Alternatives rejected

- **A hosted map by default** (OpenFreeMap, or Google Maps in the Play
  build): every viewed area, a Child's position included, reaches a third
  party; the user kept it as an opt-in.
- **Google Maps in every app:** impossible in the F-Droid build; the web would
  need each family's paid key.
- **Raster tiles and Leaflet:** they need a raster tile server of our own or
  a hosted provider, and can't share one style with the Android app.
- **osmdroid:** archived and raster only.
- **Nominatim or Photon, public or self-hosted:** the public servers forbid
  tracking apps and personal data; self-hosted needs PostgreSQL or a JVM with
  many GB of memory.
- **The map file in `<data>/files/`:** 4 GB in every one of the 7 archives.

## For the build

Each is a prototype step for the build, with the fallback if it fails:

- **MapLibre Compose sending the session with each tile request.**
  Fallback: MapLibre Native Android's map view inside Compose, given an
  `OkHttpClient` that adds the `Authorization` header.
- **Place names from the tiles** on a few real positions. Fallback: only the
  family's places are named.
- **Merging the world at zoom 0–8 with a full-detail country.** Fallback: two
  PMTiles sources in the style, drawn one over the other.
- **Where the extract comes from:** ask Protomaps whether many instances may
  extract from `build.protomaps.com`. Fallback: the project keeps its own copy
  of a build. Whether the 58 MB `pmtiles` binary is bundled or fetched, as
  ffmpeg is ([installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md)),
  is decided then.
- **Google Maps in the Play build:** the API key and its Google Cloud project,
  and whether the SDK reads a key set at run time.

## Amendment 2026-12-21: address search

Agreed with the user in [Location redesign](/tasks/b6d57ded-5c32-440d-891c-0d50573385da),
by [the redesign, B.5](../design/redesign.html#s-b5). Adding a place starts
with a search for an address or place, in the first version instead of later.

- With the map file, the server searches a name index it builds from the
  file when it is installed: address points with house numbers (zoom 15
  only), streets, towns and districts, and named places with their kind. It is
  kept next to the map file, out of backups, and nothing leaves the server. A
  country at zoom 12 has no house numbers.
- With MapTiler or Stadia Maps, the search goes to the provider's own search
  on the family's key, through the server. Only the words go: no position, no
  focus point, no box. OpenFreeMap has no search, so the map file is searched
  if there is one; otherwise adding a place is by pin only. Google Maps in the
  Play build doesn't change where the search runs.
- Letters match with or without accents. The phone puts the family's own
  places first and orders the rest by distance from the member's last
  position, worked out on the phone.
- The address isn't stored; a place keeps its name, icon, point and radius.
- Dropping a pin, on the map or at where the member is now, stays.

### Reasons

- The search runs where the map does: on the family's server for the map file,
  so no typed word leaves it, and on the family's own hosted key otherwise,
  sent only the words.
- An index built from the map file needs no second service, which is why
  Photon and Nominatim stay rejected.
- Ordering by distance on the phone keeps the member's position off the
  provider.

### Alternatives rejected

- **Sending the member's position as a focus point or box:** it would tell the
  provider where the member is; the phone orders the results instead.
- **Storing the address with the place:** nothing needs it once the pin is set.
