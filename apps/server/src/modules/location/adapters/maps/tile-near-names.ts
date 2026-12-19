import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { VectorTile, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { MapTiles, StoredTile } from "../../ports/map-file.ts";
import type { NearName, NearNames } from "../../ports/near-names.ts";

/**
 * Names the road and area near a position from the family's map file, a Protomaps basemap v4
 * extract (docs/location/maps.md#place-names, https://docs.protomaps.com/basemaps/layers): no
 * position ever leaves the server.
 */

const gunzipAsync = promisify(gunzip);

/** Zoom 15 has every street; deeper zooms add nothing the names need. */
const MOST_DETAILED_ZOOM = 15;
/**
 * Below zoom 12 the tiles keep only major roads and big towns, so a file with only the world at
 * zoom 0–8 there names nothing; a country at zoom 12 still gives the town.
 */
const LEAST_DETAILED_ZOOM = 12;
/**
 * The area comes from the zoom 12 tile: about 6 km across at 52°, it holds the neighbourhood and
 * village labels around the position, which a zoom 15 tile, under 1 km across, mostly doesn't.
 */
const AREA_ZOOM = 12;
/**
 * A road is named when it passes within 100 m: a phone's fix is off by tens of metres and a city
 * block is about 100 m deep, while farther away the road says little about where the member is.
 */
const ROAD_WITHIN_M = 100;
/** A neighbourhood's label stands at its middle; 1.5 km reaches it from most of its streets. */
const NEIGHBOURHOOD_WITHIN_M = 1_500;
/** A town's or village's label: 3 km reaches past its edge, not into the next one's fields. */
const LOCALITY_WITHIN_M = 3_000;
/** The equatorial circumference the Web Mercator tiles are drawn on, in metres. */
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;

/** Roads people are on: not railways, ferries, lifts, piers or runways, whose names mislead. */
const ROAD_KINDS: ReadonlySet<string> = new Set(["highway", "major_road", "minor_road", "path"]);
const NEIGHBOURHOOD_KINDS: ReadonlySet<string> = new Set(["neighbourhood", "macrohood"]);
const LOCALITY_KINDS: ReadonlySet<string> = new Set(["locality"]);

interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

/** The point on one tile, in the tile's own pixels, and what one pixel is in metres there. */
interface OnTile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  /** The point's place across the tile, 0–1 each way. */
  readonly across: { readonly x: number; readonly y: number };
  readonly metresPerTile: number;
}

export class TileNearNames implements NearNames {
  readonly #tiles: MapTiles;
  readonly #hostedMapInUse: () => boolean;

  constructor(tiles: MapTiles, options: { readonly hostedMapInUse?: () => boolean } = {}) {
    this.#tiles = tiles;
    this.#hostedMapInUse = options.hostedMapInUse ?? (() => false);
  }

  /** Undefined with a hosted map, without a map file or a tile there, and on any reading error. */
  async near(point: Point): Promise<NearName | undefined> {
    if (this.#hostedMapInUse()) return undefined;
    try {
      return await this.#near(point);
    } catch {
      // A missing or broken map file must not break the members list: only places are named.
      return undefined;
    }
  }

  async #near(point: Point): Promise<NearName | undefined> {
    const maxZoom = await this.#tiles.maxZoom();
    if (maxZoom === undefined) return undefined;
    const detailed = await this.#mostDetailedTile(point, Math.min(MOST_DETAILED_ZOOM, maxZoom));
    if (detailed === undefined) return undefined;
    const areaTile =
      (detailed.onTile.z > AREA_ZOOM ? await this.#decoded(onTile(point, AREA_ZOOM)) : undefined) ??
      detailed;
    const road = roadNear(await this.#around(detailed, ROAD_WITHIN_M));
    const area = areaNear(await this.#around(areaTile, LOCALITY_WITHIN_M));
    return road === null && area === null ? undefined : { road, area };
  }

  /** The tile under the point at the highest zoom the file has there, from `fromZoom` down to 12. */
  async #mostDetailedTile(point: Point, fromZoom: number): Promise<DecodedTile | undefined> {
    for (let z = fromZoom; z >= LEAST_DETAILED_ZOOM; z--) {
      const found = await this.#decoded(onTile(point, z));
      if (found !== undefined) return found;
    }
    return undefined;
  }

  /**
   * The tile and those beside it that come within `withinM` of the point: a road or label just
   * across the tile's edge is nearer than one inside it, and a tile's buffer holds only a few
   * pixels of its neighbours.
   */
  async #around(tile: DecodedTile, withinM: number): Promise<readonly DecodedTile[]> {
    const neighbours = await Promise.all(
      neighboursWithin(tile.onTile, withinM).map((at) => this.#decoded(at)),
    );
    return [tile, ...neighbours.filter((each) => each !== undefined)];
  }

  async #decoded(at: OnTile): Promise<DecodedTile | undefined> {
    const stored = await this.#tiles.tile(at.z, at.x, at.y);
    if (stored === undefined) return undefined;
    return { tile: new VectorTile(new PbfReader(await bytesOf(stored))), onTile: at };
  }
}

interface DecodedTile {
  readonly tile: VectorTile;
  readonly onTile: OnTile;
}

async function bytesOf(stored: StoredTile): Promise<Uint8Array> {
  return stored.compression === "gzip" ? await gunzipAsync(stored.bytes) : stored.bytes;
}

/** The tile under the point at zoom `z`, by the Web Mercator tiling the map file uses. */
function onTile(point: Point, z: number): OnTile {
  const tiles = 2 ** z;
  const latitude = (point.latitude * Math.PI) / 180;
  const fx = ((point.longitude + 180) / 360) * tiles;
  const fy = ((1 - Math.log(Math.tan(latitude) + 1 / Math.cos(latitude)) / Math.PI) / 2) * tiles;
  const x = Math.min(tiles - 1, Math.max(0, Math.floor(fx)));
  const y = Math.min(tiles - 1, Math.max(0, Math.floor(fy)));
  return {
    z,
    x,
    y,
    across: { x: fx - x, y: fy - y },
    metresPerTile: (EARTH_CIRCUMFERENCE_M * Math.cos(latitude)) / tiles,
  };
}

/**
 * The tiles beside `at`, of the eight around it, whose square comes within `withinM` of the point,
 * the point placed on each. Wraps around the antimeridian. One ring is enough while `withinM` is
 * under a tile across: 3 km at zoom 12 is so up to about 75° north or south.
 */
function neighboursWithin(at: OnTile, withinM: number): OnTile[] {
  const tiles = 2 ** at.z;
  const reach = withinM / at.metresPerTile;
  const neighbours: OnTile[] = [];
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      if (dx === 0 && dy === 0) continue;
      const y = at.y + dy;
      if (y < 0 || y >= tiles) continue;
      if (Math.hypot(gap(dx, at.across.x), gap(dy, at.across.y)) > reach) continue;
      neighbours.push({
        ...at,
        x: (at.x + dx + tiles) % tiles,
        y,
        across: { x: at.across.x - dx, y: at.across.y - dy },
      });
    }
  }
  return neighbours;
}

/** How far, in tiles, the point is from the neighbour `offset` tiles away along one axis. */
function gap(offset: number, across: number): number {
  if (offset < 0) return across;
  return offset > 0 ? 1 - across : 0;
}

/** The nearest named road within {@link ROAD_WITHIN_M}; null for none. */
function roadNear(tiles: readonly DecodedTile[]): string | null {
  return nearestName(tiles, "roads", ROAD_KINDS, ROAD_WITHIN_M);
}

/** The nearest neighbourhood, else the nearest town or village; null for neither. */
function areaNear(tiles: readonly DecodedTile[]): string | null {
  return (
    nearestName(tiles, "places", NEIGHBOURHOOD_KINDS, NEIGHBOURHOOD_WITHIN_M) ??
    nearestName(tiles, "places", LOCALITY_KINDS, LOCALITY_WITHIN_M)
  );
}

interface Found {
  readonly name: string;
  readonly distanceM: number;
}

/** The `name` of the nearest feature of one of `kinds` in the tiles' layer within `withinM`. */
function nearestName(
  tiles: readonly DecodedTile[],
  layerName: string,
  kinds: ReadonlySet<string>,
  withinM: number,
): string | null {
  let found: Found | undefined;
  for (const { tile, onTile: at } of tiles) {
    const nearest = nearestInLayer(tile.layers[layerName], at, kinds, withinM);
    if (nearest !== undefined && (found === undefined || nearest.distanceM < found.distanceM)) {
      found = nearest;
    }
  }
  return found?.name ?? null;
}

function nearestInLayer(
  layer: VectorTileLayer | undefined,
  at: OnTile,
  kinds: ReadonlySet<string>,
  withinM: number,
): Found | undefined {
  if (layer === undefined) return undefined;
  const point = { x: at.across.x * layer.extent, y: at.across.y * layer.extent };
  const metresPerPixel = at.metresPerTile / layer.extent;
  let found: Found | undefined;
  for (let index = 0; index < layer.length; index++) {
    const feature = layer.feature(index);
    const name = feature.properties["name"];
    const kind = feature.properties["kind"];
    if (typeof name !== "string" || name === "" || typeof kind !== "string" || !kinds.has(kind)) {
      continue;
    }
    const distanceM = distanceInPixels(point, feature.loadGeometry()) * metresPerPixel;
    if (distanceM > withinM) continue;
    if (found === undefined || distanceM < found.distanceM) found = { name, distanceM };
  }
  return found;
}

interface Pixel {
  readonly x: number;
  readonly y: number;
}

/** The distance from the point to the nearest of the lines (or points: lines of one). */
function distanceInPixels(point: Pixel, lines: readonly (readonly Pixel[])[]): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    for (let index = 0; index < line.length; index++) {
      const start = line[index];
      if (start === undefined) continue;
      const end = line[index + 1] ?? start;
      nearest = Math.min(nearest, distanceToSegment(point, start, end));
    }
  }
  return nearest;
}

function distanceToSegment(point: Pixel, start: Pixel, end: Pixel): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared),
        );
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}
