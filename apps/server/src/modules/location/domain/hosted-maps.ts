/** The hosted maps an admin may switch the web and the apps to, as the contract names them. */
export type HostedMapProvider = "openfreemap" | "maptiler" | "stadia";

/** The map flavours the style comes in, matching the release's sprites. */
export type MapFlavor = "light" | "dark";

/** Whether the map comes from a hosted provider, the family's setting. */
export interface HostedMap {
  /** Null for the family's map file. */
  readonly provider: HostedMapProvider | null;
  /** The family's own key, for MapTiler and Stadia Maps; null for OpenFreeMap or none. */
  readonly apiKey: string | null;
  /** Whether the Play build's app shows Google Maps; the web and the F-Droid app keep the map. */
  readonly googleMapsInPlayApp: boolean;
}

/**
 * The hosted maps an admin may switch to (docs/location/maps.md#a-hosted-map), in one table: each
 * provider's style per flavour, its attribution and the origins its map loads from. Never
 * `tile.openstreetmap.org`, `vector.openstreetmap.org` or Nominatim's public server.
 */
export interface HostedMapTerms {
  /** The style document's URL, the family's key in it for the providers that take one. */
  readonly styleUrl: (flavor: MapFlavor, apiKey: string | null) => string;
  /** The provider's attribution, as HTML with links, as its terms ask for. */
  readonly attribution: string;
  /**
   * Every origin the style, its tiles, fonts and sprites come from. MapLibre fetches them all, the
   * sprite sheets included, so the web's CSP adds them to `connect-src` and `img-src`; its worker
   * stays `'self'`.
   */
  readonly origins: readonly string[];
}

const OPENSTREETMAP = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';

/**
 * Checked against each provider's own documents on 2026-12-19: OpenFreeMap's styles
 * (https://openfreemap.org/quick_start, `/styles/dark` too) and the attribution in its TileJSON;
 * MapTiler's map ids `streets-v2` and `streets-v2-dark` as its SDK names them; Stadia Maps'
 * `alidade_smooth` and `alidade_smooth_dark` (https://docs.stadiamaps.com/themes/) and the
 * attribution in its TileJSON. Each style loads its sources, fonts and sprites from its own origin.
 */
export const hostedMaps: Readonly<Record<HostedMapProvider, HostedMapTerms>> = {
  openfreemap: {
    styleUrl: (flavor) =>
      `https://tiles.openfreemap.org/styles/${flavor === "dark" ? "dark" : "liberty"}`,
    attribution: `<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from ${OPENSTREETMAP}`,
    origins: ["https://tiles.openfreemap.org"],
  },
  maptiler: {
    styleUrl: (flavor, apiKey) =>
      `https://api.maptiler.com/maps/${flavor === "dark" ? "streets-v2-dark" : "streets-v2"}/style.json?key=${encodeURIComponent(apiKey ?? "")}`,
    attribution: `<a href="https://www.maptiler.com/copyright/">© MapTiler</a> ${OPENSTREETMAP}`,
    origins: ["https://api.maptiler.com"],
  },
  stadia: {
    styleUrl: (flavor, apiKey) =>
      `https://tiles.stadiamaps.com/styles/${flavor === "dark" ? "alidade_smooth_dark" : "alidade_smooth"}.json?api_key=${encodeURIComponent(apiKey ?? "")}`,
    attribution: `<a href="https://stadiamaps.com/attribution/">© Stadia Maps</a> <a href="https://openmaptiles.org/">© OpenMapTiles</a> ${OPENSTREETMAP}`,
    origins: ["https://tiles.stadiamaps.com"],
  },
};

/**
 * The map file's attribution: Protomaps, whose basemap it is cut from, and OpenStreetMap, whose
 * data it holds (https://docs.protomaps.com/basemaps/downloads, its licence). Fixed here rather
 * than read from the file's metadata, so no HTML from a downloaded file reaches the screens.
 */
export const MAP_FILE_ATTRIBUTION = `<a href="https://protomaps.com">Protomaps</a> ${OPENSTREETMAP}`;
