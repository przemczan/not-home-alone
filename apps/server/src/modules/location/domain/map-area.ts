import { countryBoxes } from "./country-boxes.ts";
import { InvalidMapArea } from "./errors.ts";

/**
 * The map area an admin picks for the map file (docs/location/maps.md#the-map-file), and the boxes
 * of tiles it is cut from.
 */

/** `zoom-12` stops at zoom 12, small streets missing up close; `full` takes every zoom of the build. */
export type MapDetail = "zoom-12" | "full";

/** A city or area drawn as a box, in degrees; `east` is less than `west` across the antimeridian. */
export interface MapBoxRegion {
  readonly kind: "box";
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
  readonly detail: MapDetail;
}

/** A country, by its ISO 3166-1 alpha-2 code, cut as the boxes of its mainland parts and islands. */
export interface MapCountryRegion {
  readonly kind: "country";
  readonly code: string;
  readonly detail: MapDetail;
}

export type MapRegion = MapBoxRegion | MapCountryRegion;

export interface MapArea {
  /** The region in detail; null for the world alone. */
  readonly region: MapRegion | null;
  /** Whether the world at zoom 0–8 is added for context. */
  readonly world: boolean;
}

/** A box of tiles to take, in degrees, never across the antimeridian, at zooms minZoom–maxZoom. */
export interface TileBox {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

/**
 * The deepest zoom of a Protomaps basemap build (https://docs.protomaps.com/basemaps/downloads):
 * `full` detail takes every zoom up to it. MapLibre overzooms past it from the zoom-15 tiles.
 */
export const PROTOMAPS_MAX_ZOOM = 15;
/** `zoom-12` detail: about a tenth of `full` for a country, the small streets missing up close. */
export const ZOOM_12_MAX_ZOOM = 12;
/** The world added for context, about 566 MB (docs/location/maps.md#the-map-file). */
export const WORLD_MAX_ZOOM = 8;

/** Web Mercator's latitude limit, where the tiles end. */
const MERCATOR_MAX_LATITUDE = 85.05112878;

const WORLD: TileBox = {
  west: -180,
  south: -MERCATOR_MAX_LATITUDE,
  east: 180,
  north: MERCATOR_MAX_LATITUDE,
  minZoom: 0,
  maxZoom: WORLD_MAX_ZOOM,
};

/**
 * The boxes the area's map file is cut from: the region's, at zooms 0 up to its detail's, and the
 * world at 0–8 when added. A box across the antimeridian is split in two at it, and a country is
 * its own boxes; they may overlap, as the extractor takes the union. Throws InvalidMapArea for a
 * country with no boxes, or an area of neither a region nor the world.
 */
export function tileBoxesOf(area: MapArea): readonly TileBox[] {
  if (area.region === null && !area.world) {
    throw new InvalidMapArea("Pick a region, the world, or both.");
  }
  return [
    ...(area.region === null ? [] : regionBoxes(area.region)),
    ...(area.world ? [WORLD] : []),
  ];
}

function regionBoxes(region: MapRegion): readonly TileBox[] {
  const zooms = { minZoom: 0, maxZoom: maxZoomOf(region.detail) };
  if (region.kind === "country") {
    const boxes = countryBoxes[region.code];
    if (boxes === undefined) {
      throw new InvalidMapArea(`There is no country with the code ${region.code}.`);
    }
    return boxes.map((box) => ({ ...box, ...zooms }));
  }
  const { west, south, east, north } = region;
  if (east >= west) return [{ west, south, east, north, ...zooms }];
  return [
    { west, south, east: 180, north, ...zooms },
    { west: -180, south, east, north, ...zooms },
  ];
}

function maxZoomOf(detail: MapDetail): number {
  return detail === "full" ? PROTOMAPS_MAX_ZOOM : ZOOM_12_MAX_ZOOM;
}

/**
 * The area written the same way whatever order its fields came in, so two requests for one area
 * share a cached plan.
 */
export function mapAreaKey(area: MapArea): string {
  const region = area.region;
  const canonical =
    region === null
      ? null
      : region.kind === "country"
        ? ["country", region.code, region.detail]
        : ["box", region.west, region.south, region.east, region.north, region.detail];
  return JSON.stringify([canonical, area.world]);
}
