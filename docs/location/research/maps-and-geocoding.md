# Maps and place names for a self-hosted instance: notes

How the web app and the Android app can show a map and turn a position into a
place name without sending family locations to a third party, within the tile
providers' terms. Covers OpenStreetMap's tile policy, hosted tile services,
self-hosted vector tiles and their size, map libraries, reverse geocoding,
licences and attribution, and what a map request gives away. Ends with a
recommended approach for the
[technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e). Checked
2026-12-18.

## How this was gathered

- Sources: the OSM Foundation's usage policies and attribution guideline, the
  providers' pricing and terms pages, the Protomaps docs and build list, the
  READMEs and changelogs of MapLibre GL JS, MapLibre Native, MapLibre Compose,
  Leaflet, osmdroid, Photon, OpenMapTiles and OpenFreeMap, and the npm and
  GitHub release records. Every fact carries its link; the links are listed
  under [Sources](#sources).
- **Measured:** the region sizes in [Self-hosted vector tiles](#self-hosted-vector-tiles)
  come from `pmtiles extract --dry-run` (go-pmtiles 1.31.2) against the
  Protomaps daily build of 2026-12-18. A dry run reads only the archive's
  directories and prints the size the extract would have.
- **Unverified** marks what rests on a secondary source or our own inference.
- The frame: one Node process on a 2 GB, 64-bit server such as a Raspberry
  Pi 4 or 5, with SQLite and no second service beside it
  ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md));
  a backup is the database plus `<data>/files/`
  ([architecture 0009](../../architecture/decisions/0009-backups-cover-files.md),
  [installation 0007](../../installation/decisions/0007-backups.md)); the
  install preflight asks for 2 GB free under `/var/lib`
  ([install script](../../installation/install-script.md#as-built)); the
  server sends a content security policy that allows only the instance itself
  (`default-src 'self'`, `worker-src 'self'`, in `apps/server/src/app.test.ts`);
  the Android app is Compose Multiplatform in `apps/mobile`, with Google code
  only in the `play` flavor
  ([mobile-app 0001](../../mobile-app/decisions/0001-kmp-project-layout.md),
  [0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).

## What a map request gives away

A map is drawn from tiles: square pieces of the map, each named by its zoom
level and its column and row (`z/x/y`). The app asks for the tiles that cover
what is on screen, so whoever serves the tiles sees where the member is
looking.

- **The area, and how closely.** At zoom 15, the closest the Protomaps
  basemap goes, a tile in Poland is about 750 m wide (40,075 km × cos 52° ÷
  2¹⁵); at zoom 14 about 1.5 km. Our own arithmetic.
- **Who, when and from where.** Each request carries the member's IP address
  and the time. From a browser it also carries the `Referer`, the family's
  own address (the OSM policy requires browsers to send it, see
  [OSM tile policy][osm-tiles] §3.1).
- **Why this matters for Location more than for most maps.** When a Parent
  opens a Child's position, the app centres the map there. The tile server
  then learns, within a few minutes and to the nearest few hundred metres,
  where that Child is, tied to the Parent's IP and the family's domain. Our
  inference, but it follows directly from how tiles are requested.
- **A reverse geocoder learns more.** It gets the exact coordinates, not a
  tile.
- **Fonts and icons give away little.** A MapLibre style also loads glyph
  ranges (by script, such as Latin or Cyrillic) and a sprite sheet. These
  show the map's languages, not the area. Our inference from how MapLibre
  styles name them (`{fontstack}/{range}.pbf`).
- **A proxy hides the member, not the area.** If the family's server fetches
  tiles for its members, the provider sees the server's IP instead of each
  phone's, but still sees every area viewed. The OSM policy also discourages
  caching proxies and forbids hiding many clients behind one anonymous
  identity ([OSM tile policy][osm-tiles] §3.4, §5).
- **The OSM Foundation asks not to be sent personal data** by any of its
  services ([OSM tile policy][osm-tiles] §6, [Nominatim policy][nominatim]).

So the only way to send no family location to anyone is to serve the tiles,
and turn positions into names, on the family's own server.

## OpenStreetMap's own tile servers

### Raster tiles, `tile.openstreetmap.org`

From the [tile usage policy][osm-tiles]:

- **Must:** the HTTPS URL `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,
  visible attribution, a `User-Agent` naming the app (a library default such
  as `okhttp/x.y` is blocked), a `Referer` from web pages, and caching for at
  least 7 days or as the headers say.
- **Must not:** bulk download or offer "save area for offline"; send
  `no-cache` headers; strip the `Referer`.
- **Should:** not hard-code the URL, so it can be switched without an app
  update; link to `openstreetmap.org/fixthemap`; publish a contact email.
- **No number** defines heavy use. Access "may be blocked, without notice"
  if use degrades the service, and the policy warns commercial services and
  those that ask for donations that access may be withdrawn at any point.
- **Fit for NotHomeAlone:** allowed for normal viewing, but every family's
  instance would send its members' viewed areas to the OSMF, there is no
  offline use, and many instances add up to one app's load with no say over
  it. Not a default.

### Vector tiles, `vector.openstreetmap.org`

- The same rules: attribution, an identifying `User-Agent`, a `Referer` from
  the web, no `no-cache`, 7-day caching, no bulk download, no hard-coded URL
  recommended ([OSM vector tile policy][osm-vector]).
- Tiles are in the Shortbread schema; an old major version gets updates for
  a month and stays for two more after a new one ([OSM vector tile policy][osm-vector]).
- Same privacy result as raster tiles.

## Hosted tile services

MapTiler, Stadia and Thunderforest all need an account, and a key at least
for the Android app, which a family would have to create themselves:
NotHomeAlone can't ship one shared key for every instance. With every
service in the table, including OpenFreeMap, each viewed area goes to the
provider.

| Service | Key | Free plan | Paid | Offline and caching | Source |
| --- | --- | --- | --- | --- | --- |
| **MapTiler Cloud** | Yes | Non-commercial, personal or testing; MapTiler logo on the map; a monthly quota (100,000 requests and 5,000 map sessions per third-party listings, **unverified**); maps may be suspended for the rest of the month when it runs out | From $30 a month | Per plan | [pricing][mt-pricing], [terms][mt-terms], [quota][mt-quota] |
| **Stadia Maps** | Yes for apps; websites may use domain-based auth instead (checks `Origin` and `Referer`); none on `localhost` | 200,000 credits a month, no commercial use, no overage billing | $20 a month for 1,000,000 credits, commercial use | Per plan | [pricing][stadia-pricing], [auth][stadia-auth] |
| **Thunderforest** | Yes, a 32-character key in the URL | "Hobby Project": 150,000 tile requests a month, offered at their discretion; a vector or static request counts as 10 | From $125 (€115) a month for 1.5 million | Caching in the browser and on the device for offline use allowed; caching proxies and bulk downloading not | [pricing][tf-pricing], [terms][tf-terms], [keys][tf-keys] |
| **OpenFreeMap** (public instance) | No key, no account, no cookies | No limit on views or requests | Custom subdomain with SLA on request | Offline downloads allowed, each at most 3,000 tiles and 50 MB, at most 4 parallel requests, with an identifying `User-Agent` | [openfreemap.org][ofm] |

- **Who would be the customer.** NotHomeAlone is free software a family runs
  for itself, so a family's own use is plausibly "personal" or
  "non-commercial". That is our reading, **unverified** against each
  provider; a publisher-level key for all instances would be commercial use
  and would leak every family's areas to one account.
- **Thunderforest** processes visitors' IP addresses under its Data
  Processing Agreement ([terms][tf-terms]), which says plainly that the
  requests carry personal data.
- **OpenFreeMap** is the only one with no key, so an admin could switch it on
  without signing up. It runs on sponsorship with no SLA ([openfreemap.org][ofm]).

## Self-hosted vector tiles

### Protomaps and PMTiles

- **PMTiles** is a single-file archive of map tiles, read by byte ranges. The
  format is an open specification in the public domain
  ([Protomaps basemaps][pm-basemaps]).
- **The Protomaps basemap** is a general-purpose vector map from
  OpenStreetMap: places, roads, water, buildings, points of interest,
  zoom 0 to 15 ([downloads][pm-downloads]). Its `buildings` layer has address
  points with a house number at zoom 15, its `roads` and `places` layers have
  names ([layers][pm-layers]).
- **Builds:** a daily planet build at `build.protomaps.com`, version 4.15.2
  on 2026-12-18; the bucket keeps a week of daily builds and the latest of
  each patch version ([downloads][pm-downloads], [build list][pm-builds]).
  The downloads page asks not to hotlink the builds but to copy the tileset
  to your own storage ([downloads][pm-downloads]).
- **Cutting a region:** `pmtiles extract` takes a `--bbox`, a GeoJSON
  `--region` and a `--maxzoom`, and reads straight from the remote build by
  HTTP range requests, so the planet is never downloaded. `pmtiles merge`
  joins archives that don't overlap ([CLI][pm-cli]).
- **Licences:** the code and styles are BSD-3; the tiles are a Produced Work
  of OpenStreetMap under the ODbL and must show "© OpenStreetMap" visibly;
  attributing Protomaps is asked for but not required. A modified fork or a
  tiles API built on them must not be called Protomaps
  ([Protomaps basemaps][pm-basemaps]).
- **Fonts and sprites** are in the `basemaps-assets` repository
  ([Protomaps basemaps][pm-basemaps]), so they can ship with the app rather
  than load from GitHub.

### Sizes, measured

From the 2026-12-18 build. Each zoom level roughly doubles the size
([downloads][pm-downloads]).

| Extract | Zoom | Tiles | Size |
| --- | --- | --- | --- |
| The planet, whole | 0–15 | | 140.5 GB |
| The planet | 0–8 | 33,311 | 566 MB |
| The planet | 0–10 | 657,918 | 3.8 GB |
| Poland (bbox 14.07,49.0,24.15,54.84) | 0–15 | 1,014,546 | 4.1 GB |
| Poland | 0–12 | 16,449 | 545 MB |
| Germany (bbox 5.87,47.27,15.04,55.06) | 0–15 | 1,152,644 | 7.2 GB |
| Warsaw and around (bbox 20.6,51.95,21.4,52.45) | 0–15 | 7,463 | 110 MB |

- **Below zoom 15 the map still zooms in.** MapLibre over-zooms vector tiles
  past the archive's last level, so a zoom-12 extract stays sharp but lacks
  small streets, buildings and points of interest at street level. Our
  inference from how vector tiles work; the exact look is **unverified**.
- **A mix is possible:** the planet at zoom 0–8 for context plus the home
  country at full detail, merged into one file, about 4.7 GB for Poland.
  **Unverified:** `extract --minzoom` warns it may need many more requests
  ([CLI][pm-cli]), and we did not run the merge.

### How it fits the server

- **Disk:** the preflight's 2 GB free ([install script](../../installation/install-script.md#as-built))
  holds a city or a country at zoom 12, not a whole country at zoom 15. A Pi
  on a 32 GB SD card holds Poland at full detail with room left; the free
  space alert ([installation 0017](../../installation/decisions/0017-free-space-alert.md))
  must count the map file. Our inference.
- **Memory and processes:** reading a PMTiles file is a byte-range read plus
  a small directory cache, so it fits in the one Node process
  ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).
  The `pmtiles` npm package (4.5.0, BSD-3) reads archives in JavaScript
  ([npm][npm-pmtiles]); `pmtiles serve` (Go) is an alternative but would be a
  second process ([CLI][pm-cli]).
- **Two ways to serve it:**
  - **The raw file over HTTP range requests**, read by `pmtiles.js` in the
    browser or by MapLibre Native's `pmtiles://` support.
  - **A `z/x/y` endpoint** that the server answers from the file, which "works
    with more clients and can result in lower latency" ([CLI][pm-cli]). It
    also gives ordinary caching headers and one sign-in check per tile.
- **Backups:** a backup is a copy of the database plus hard links of
  `<data>/files/`, and each daily snapshot is also written as a `.tar`
  archive to the admin's USB disk or NAS, the newest 7 kept
  ([installation 0007](../../installation/decisions/0007-backups.md)). Hard
  links cost nothing on the server, but a 4 GB map in `<data>/files/` would
  put 4 GB into every archive, 28 GB for the 7 kept. The map file is not
  family data and can be downloaded again, so it belongs in its own folder
  such as `<data>/maps/`, out of snapshots and archives. In the container it
  lives in the same one volume. A restore then needs the map downloaded
  again, or the old file kept. Our inference.
- **Getting the file:** an admin command or a Settings screen could run the
  extract against the Protomaps build. The download shows the chosen region
  to the build's host once, which is coarse and not a live position. Two
  open points: the go-pmtiles binary is 58 MB (we would bundle or fetch it as
  with ffmpeg, [installation 0023](../../installation/decisions/0023-bundled-ffmpeg.md)),
  and many instances extracting from `build.protomaps.com` may count as the
  hotlinking the downloads page discourages, so the project may need to ask
  Protomaps or keep its own copy. **Unverified.**
- **Updating:** roads change slowly; refreshing the file every few months is
  enough for a family map. Our inference.

### OpenMapTiles

- **A vector tile schema**, also from OpenStreetMap. Code BSD; the schema's
  design is CC-BY, and maps built on it must visibly credit "OpenMapTiles"
  with a link to `openmaptiles.org`, as well as OpenStreetMap
  ([OpenMapTiles README][omt]).
- **Getting tiles:** building them needs the OpenMapTiles toolchain or
  Planetiler on a big machine; ready-made extracts are sold by MapTiler
  ([OpenMapTiles][omt-site]). OpenFreeMap publishes weekly planet downloads in
  Btrfs, MBTiles and PMTiles, and its self-hosting is a deploy script for a
  clean Ubuntu server, not a package ([OpenFreeMap README][ofm-readme]).
- **Fit:** no daily build to cut regions from, and an extra attribution.
  Protomaps fits better.

## Map libraries

### Web app

| | MapLibre GL JS | Leaflet |
| --- | --- | --- |
| Version | 6.22.0 ([npm][npm-maplibre]) | 1.9.4 from 2023-05-18; 2.0 in beta ([npm][npm-leaflet]) |
| Licence | BSD-3 ([package][npm-maplibre]) | BSD-2 ([package][npm-leaflet]) |
| Tiles | Vector (and raster), styled in the browser; PMTiles through the `pmtiles` protocol | Raster; vector only through plugins |
| CSP | Since 6.0 an ES module only, and "the ESM build loads its worker as a real URL, so `worker-src blob:` is no longer required" ([changelog][ml-js-changelog]); fits our `worker-src 'self'` | No workers |

- **MapLibre GL JS fits:** self-hosted tiles are vector tiles, and the same
  style file can drive the web and the Android map.
- **Leaflet** would need raster tiles, which means a raster tile server on
  the family's box or a hosted raster provider.
- **Bundling:** MapLibre GL JS is large; load it only on the map's route, as
  a lazily loaded chunk. Our inference.

### Android app (Compose Multiplatform)

| | MapLibre Native Android | MapLibre Compose | osmdroid |
| --- | --- | --- | --- |
| Status | 13.8.x, active ([changelog][ml-android-changelog]) | 0.22.0 from 2026-12-17; Android, iOS and web Beta, desktop Alpha; "minor releases can contain breaking changes" ([README][ml-compose]) | Archived on 2024-11-20, "will no longer receive updates or new releases"; last release 6.1.20 ([GitHub][osmdroid]) |
| Licence | BSD-2 | BSD-3 ([GitHub][ml-compose]) | Apache-2.0 ([GitHub][osmdroid]) |
| Google code | None since 10.0.0, which removed the Google location engine "to make MapLibre Native for Android fully FLOSS" ([changelog][ml-android-changelog]) | Wraps MapLibre Native Android 13.7.1 ([versions][ml-compose-versions]) | None |
| PMTiles | Since 11.8.0; `pmtiles://` from assets or a URL ([changelog][ml-android-changelog]) | Through MapLibre Native | No |

- **MapLibre Compose** gives a Compose API in `commonMain` and renders with
  MapLibre Native on every platform, so a later iOS app reuses the map
  ([README][ml-compose]). It is pre-1.0, so pin its version.
- **osmdroid** is archived and raster only: ruled out.
- **Google Maps SDK** sends map use to Google and is only allowed in the
  `play` flavor ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)):
  ruled out.
- **Signing in to the tile endpoint:** MapLibre Native Android fetches
  through OkHttp, and an app can give it its own `OkHttpClient` to add the
  session's `Authorization` header. **Unverified** for MapLibre Compose,
  which owns the map view.
- **Offline:** MapLibre Native has an ambient cache and offline regions
  ([changelog][ml-android-changelog]). With our own tiles, prefetching is
  ours to allow.

## Reverse geocoding: turning a position into a name

### Nominatim, OSMF's public server

From the [Nominatim usage policy][nominatim]:

- An absolute maximum of 1 request a second, summed over all an
  application's users; an identifying `User-Agent` or `Referer`; attribution.
- Apps must be able to switch the service without an update, and should
  proxy and cache.
- "Periodic requests from apps are considered bulk geocoding and as such are
  strongly discouraged."
- Forbidden: client-side autocomplete, systematic queries, and "applications
  and services whose primary function is related to geocoding must run their
  own service. This includes but is not limited to package/vehicle tracking
  applications".
- "Please do not submit personal data or other confidential material."
- **Fit:** a family location app naming each new position is periodic,
  tracking-like and sends exact positions of children. Ruled out.

### Photon

- Search-as-you-type and reverse geocoding on OpenStreetMap data, built on
  OpenSearch; Apache-2.0 ([Photon README][photon]).
- Needs Java 21 or newer; a planet database takes about 95 GB of disk, and at
  least 64 GB of memory is recommended. Country dumps are published
  ([Photon README][photon]).
- **Fit:** a JVM with OpenSearch is far past "a few hundred MB idle"
  ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)),
  even for one country. The public instance at `photon.komoot.io` would send
  positions to a third party. Ruled out for the default.

### Self-hosted Nominatim

- Runs on PostgreSQL with PostGIS, and the policy points heavy users to
  "install your own instance" ([Nominatim policy][nominatim]). A second
  database server is ruled out ([architecture 0001](../../architecture/decisions/0001-minimum-target-server.md)).

### Hosted geocoders

- Stadia, MapTiler and others sell geocoding on the same keys and plans as
  their tiles ([Stadia pricing][stadia-pricing], [MapTiler pricing][mt-pricing]).
  Each request carries an exact position. Only as an admin's own opt-in.

### From the map tiles themselves

- The Protomaps tiles at zoom 15 already hold road names, place names
  (neighbourhood, town) and address points with house numbers
  ([layers][pm-layers]). The server can read the one tile under a position
  and name the nearest road and the place it lies in, such as "near
  Marszałkowska, Śródmieście". Our inference; the quality, especially
  without street names on address points, is **unverified** and wants a
  prototype.
- Nothing leaves the server, nothing new is installed, and it works offline
  wherever the map works.

### No geocoding

- A family names its own places: Home, School, Grandma's
  ([other apps' features](other-apps-features.md)). A position inside a saved
  place shows that name; elsewhere the map itself shows where. Address search
  when adding a place can be replaced by dropping a pin on the map.

## Licences and attribution

- **OpenStreetMap data is ODbL.** A browsable map must credit "OpenStreetMap"
  in a corner of the map, adjacent to it, or on a splash screen; the credit
  must link to `openstreetmap.org/copyright` or the app must show the licence
  somewhere easy to find. "© OpenStreetMap contributors" is acceptable. If
  the credit is collapsed, an "(i)" button or an About entry must still lead
  to it ([attribution guideline][osm-attrib], [copyright][osm-copyright]).
- **A geocoder built on OSM data must credit OpenStreetMap, and so must the
  app using it** ([attribution guideline][osm-attrib]). The tiles-based names
  above count: beside a map the map's credit covers them; where a name shows
  without a map, such as in a notification, the app's About entry carries
  the credit. A single result need not carry it. Our reading of the
  guideline.
- **Protomaps:** code BSD-3, tiles ODbL with "© OpenStreetMap", Protomaps
  credit optional ([Protomaps basemaps][pm-basemaps]).
- **OpenMapTiles:** "© OpenMapTiles" with a link, as well
  ([OpenMapTiles README][omt]).
- **Libraries:** MapLibre GL JS BSD-3, MapLibre Native BSD-2, MapLibre
  Compose BSD-3, `pmtiles` BSD-3: all compatible with publishing the app on
  F-Droid ([mobile-app 0011](../../mobile-app/decisions/0011-play-and-fdroid-flavors.md)).
- **Hosted services** add their own: MapTiler's free plan shows the MapTiler
  logo ([pricing][mt-pricing]).
- MapLibre's attribution control shows the style's or source's `attribution`
  text in a corner, so the credit comes from the tileset's metadata. Our
  inference.

## Recommended approach

For the [technical approach](/tasks/922b7418-9a31-4f10-8726-d6cac48f021e) to
decide.

1. **Tiles from the family's own server, by default.** A Protomaps PMTiles
   extract in `<data>/maps/`, served by the app process as a `z/x/y` endpoint
   behind sign-in. No family location leaves the server, no key, no
   provider's terms to follow, and the same file works offline.
2. **The admin picks the map's area.** A command and a Settings screen run
   the extract: a city (about 100 MB), a country at zoom 12 (about 0.5 GB) or
   at full detail (about 4 GB for Poland), with the planet at zoom 0–8
   (566 MB) for context if the merge proves out. Show the size and the free
   space before downloading. The install itself downloads no map.
3. **Keep the map file out of backups**, re-download it after a restore, and
   count it in the free space alert.
4. **Fonts, sprites and the style ship with the release**, so the map loads
   nothing from outside the instance and the CSP stays `'self'`.
5. **MapLibre GL JS 6 in the web app**, loaded only on the map's route.
   **MapLibre Compose on Android**, pinned to a version, with MapLibre Native
   Android underneath; the tile request carries the session (to prototype,
   see below).
6. **Place names from the family's places first**, then "near <road>,
   <place>" read from the tiles on the server. No external geocoder. Adding a
   place by dropping a pin; address search can come later.
7. **An optional hosted map, off by default.** An admin may switch the tiles
   to a hosted service (OpenFreeMap needs no key; MapTiler, Stadia and
   Thunderforest need the family's own key), shown with a plain warning that
   the provider then sees which areas members look at. Never
   `tile.openstreetmap.org` or Nominatim's public server.
8. **"© OpenStreetMap" in the corner of every map**, linking to
   `openstreetmap.org/copyright`, plus a "Data licences" entry in About.

Before deciding, settle four open points:

- Prototype the tiles-based place names on a few real positions.
- Prototype MapLibre Compose sending the session with each tile request.
  If it can't, the Android app needs another way to sign in to tiles.
- Try the merge of the planet at zoom 0–8 with a full-detail country.
- Ask Protomaps whether many instances may extract from their build, or
  keep the project's own copy.

## Sources

[osm-tiles]: https://operations.osmfoundation.org/policies/tiles/
[osm-vector]: https://operations.osmfoundation.org/policies/vector/
[nominatim]: https://operations.osmfoundation.org/policies/nominatim/
[osm-attrib]: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
[osm-copyright]: https://www.openstreetmap.org/copyright
[mt-pricing]: https://www.maptiler.com/cloud/pricing/
[mt-terms]: https://www.maptiler.com/cloud/terms/
[mt-quota]: https://docs.maptiler.com/guides/account/sessions-vs-requests/
[stadia-pricing]: https://stadiamaps.com/pricing/
[stadia-auth]: https://docs.stadiamaps.com/authentication/
[tf-pricing]: https://www.thunderforest.com/pricing/
[tf-terms]: https://www.thunderforest.com/terms/
[tf-keys]: https://www.thunderforest.com/docs/apikeys/
[ofm]: https://openfreemap.org/
[ofm-readme]: https://github.com/hyperknot/openfreemap
[pm-downloads]: https://docs.protomaps.com/basemaps/downloads
[pm-builds]: https://maps.protomaps.com/builds
[pm-layers]: https://docs.protomaps.com/basemaps/layers
[pm-cli]: https://docs.protomaps.com/pmtiles/cli
[pm-basemaps]: https://github.com/protomaps/basemaps
[npm-pmtiles]: https://www.npmjs.com/package/pmtiles
[omt]: https://github.com/openmaptiles/openmaptiles
[omt-site]: https://openmaptiles.org/
[npm-maplibre]: https://www.npmjs.com/package/maplibre-gl
[ml-js-changelog]: https://github.com/maplibre/maplibre-gl-js/blob/main/CHANGELOG.md
[npm-leaflet]: https://www.npmjs.com/package/leaflet
[ml-android-changelog]: https://github.com/maplibre/maplibre-native/blob/main/platform/android/CHANGELOG.md
[ml-compose]: https://github.com/maplibre/maplibre-compose
[ml-compose-versions]: https://github.com/maplibre/maplibre-compose/blob/main/gradle/libs.versions.toml
[osmdroid]: https://github.com/osmdroid/osmdroid
[photon]: https://github.com/komoot/photon

- OSM Foundation: [tile usage policy][osm-tiles], [vector tile usage policy][osm-vector], [Nominatim usage policy][nominatim], [attribution guideline][osm-attrib], [copyright and licence][osm-copyright].
- MapTiler: [pricing][mt-pricing], [terms][mt-terms], [sessions and requests][mt-quota].
- Stadia Maps: [pricing][stadia-pricing], [authentication][stadia-auth].
- Thunderforest: [pricing][tf-pricing], [terms][tf-terms], [API keys][tf-keys].
- OpenFreeMap: [site][ofm], [README][ofm-readme].
- Protomaps: [basemap downloads][pm-downloads], [daily builds][pm-builds], [basemap layers][pm-layers], [PMTiles CLI][pm-cli], [basemaps README and licences][pm-basemaps], [`pmtiles` on npm][npm-pmtiles].
- OpenMapTiles: [README and licence][omt], [site][omt-site].
- MapLibre: [`maplibre-gl` on npm][npm-maplibre], [GL JS changelog][ml-js-changelog], [Native Android changelog][ml-android-changelog], [MapLibre Compose][ml-compose], [its versions][ml-compose-versions].
- [Leaflet on npm][npm-leaflet], [osmdroid][osmdroid], [Photon][photon].
