/**
 * Generates apps/server/src/modules/location/domain/country-boxes.ts: the bounding boxes, in degrees,
 * the server cuts a country's offline map from, keyed by ISO 3166-1 alpha-2 code.
 *
 * Source: Natural Earth (public domain), 1:50m admin_0 map units, pinned to a commit of
 * nvkelso/natural-earth-vector and checked against a sha256.
 *
 * The rule:
 * - A country is the map units whose ISO_A2_EH code (ISO_A2 when that is "-99") is its code. Map units
 *   that carry their own ISO code (French Guiana GF, Svalbard SJ, Hawaii-like overseas territories
 *   with their own code, ...) are therefore not part of the parent; units without a usable code are
 *   skipped. Units that share a code (England, Scotland, Wales and N. Ireland for GB; Jan Mayen for NO)
 *   are one country.
 * - Each polygon of the country gets its own box (outer ring). Natural Earth cuts polygons at the
 *   antimeridian, so no box crosses it; a country on both sides (Russia, Fiji, New Zealand's Chathams,
 *   Alaska's Aleutians) simply gets boxes on both sides, and the merge below never joins them.
 * - Polygons whose box is under 0.1% of the area of the country's largest polygon box are dropped
 *   (islets; Hawaii's main islands stay).
 * - Boxes are then merged greedily while two of them overlap or while the box around both is under
 *   1.2 times the sum of their areas. So an island next to the mainland (Corsica, Sicily) joins it,
 *   while a far island (Hawaii, Jan Mayen, the Chathams) keeps a box of its own instead of stretching
 *   the mainland's.
 * - Boxes are clamped to latitude +-85.05112878 (the Web Mercator limit) and rounded outward to 4
 *   decimals.
 *
 *   node scripts/location/generate-country-boxes.ts [path/to/ne_50m_admin_0_map_units.geojson]
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const COMMIT = "ca96624a56bd078437bca8184e78163e5039ad19";
const FILE = "ne_50m_admin_0_map_units.geojson";
export const SOURCE_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${COMMIT}/geojson/${FILE}`;
const SHA256 = "b8d421aca6e9e08e8cdf09cc26af111cc3e0deba4fe915611d58ade71e8a4db0";
const OUTPUT = "apps/server/src/modules/location/domain/country-boxes.ts";

const MAX_LATITUDE = 85.05112878;
const MERGE_RATIO = 1.2;
const MIN_AREA_FRACTION = 0.001;

export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

type Position = readonly number[];
type Ring = readonly Position[];
interface Feature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown } | null;
}

const area = (b: Box): number => (b.east - b.west) * (b.north - b.south);

const overlap = (a: Box, b: Box): boolean =>
  a.west <= b.east && b.west <= a.east && a.south <= b.north && b.south <= a.north;

const union = (a: Box, b: Box): Box => ({
  west: Math.min(a.west, b.west),
  south: Math.min(a.south, b.south),
  east: Math.max(a.east, b.east),
  north: Math.max(a.north, b.north),
});

export function mergeBoxes(input: readonly Box[]): Box[] {
  const boxes = [...input];
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < boxes.length && !merged; i++) {
      for (let j = i + 1; j < boxes.length && !merged; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const both = union(a, b);
        if (overlap(a, b) || area(both) < MERGE_RATIO * (area(a) + area(b))) {
          boxes[i] = both;
          boxes.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return boxes;
}

const floor4 = (x: number): number => Math.floor(Number((x * 1e4).toFixed(6))) / 1e4;
const ceil4 = (x: number): number => Math.ceil(Number((x * 1e4).toFixed(6))) / 1e4;
const clamp = (lat: number): number => Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat));

function ringBox(ring: Ring): Box {
  const box = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [lon, lat] of ring) {
    if (lon === undefined || lat === undefined) continue;
    box.west = Math.min(box.west, lon);
    box.east = Math.max(box.east, lon);
    box.south = Math.min(box.south, lat);
    box.north = Math.max(box.north, lat);
  }
  return box;
}

const isPosition = (value: unknown): value is Position =>
  Array.isArray(value) && value.every((n) => typeof n === "number");

const isRing = (value: unknown): value is Ring => Array.isArray(value) && value.every(isPosition);

/** The outer ring of a GeoJSON polygon's coordinates, or null when they aren't a polygon. */
function outerRing(polygon: unknown): Ring | null {
  if (!Array.isArray(polygon)) return null;
  const [outer]: unknown[] = polygon;
  return isRing(outer) ? outer : null;
}

function polygons(geometry: Feature["geometry"]): Ring[] {
  if (geometry === null) return [];
  const { type, coordinates } = geometry;
  const outers =
    type === "Polygon"
      ? [outerRing(coordinates)]
      : type === "MultiPolygon" && Array.isArray(coordinates)
        ? coordinates.map(outerRing)
        : [];
  return outers.filter((ring) => ring !== null);
}

function codeOf(properties: Record<string, unknown>): string | null {
  for (const key of ["ISO_A2_EH", "ISO_A2"]) {
    const value = properties[key];
    if (typeof value === "string" && /^[A-Z]{2}$/.test(value)) return value;
  }
  return null;
}

export function countryBoxes(geojson: { features: readonly Feature[] }): Record<string, Box[]> {
  const byCode = new Map<string, Box[]>();
  for (const feature of geojson.features) {
    const code = codeOf(feature.properties);
    if (code === null) continue;
    const list = byCode.get(code) ?? [];
    for (const ring of polygons(feature.geometry)) list.push(ringBox(ring));
    byCode.set(code, list);
  }
  const result: Record<string, Box[]> = {};
  for (const code of [...byCode.keys()].toSorted()) {
    const all = byCode.get(code)!;
    const largest = Math.max(...all.map(area));
    const boxes = mergeBoxes(all.filter((b) => area(b) >= MIN_AREA_FRACTION * largest))
      .map((b) => ({
        west: floor4(b.west),
        south: clamp(floor4(b.south)),
        east: ceil4(b.east),
        north: clamp(ceil4(b.north)),
      }))
      .filter((b) => b.west < b.east && b.south < b.north)
      .toSorted((a, b) => a.west - b.west || a.south - b.south);
    if (boxes.length > 0) result[code] = boxes;
  }
  return result;
}

function render(boxes: Record<string, Box[]>): string {
  const lines = Object.entries(boxes).map(
    ([code, list]) =>
      `  ${code}: [${list
        .map((b) => `{ west: ${b.west}, south: ${b.south}, east: ${b.east}, north: ${b.north} }`)
        .join(", ")}],`,
  );
  return `// Generated by scripts/location/generate-country-boxes.ts. Do not edit by hand.
// Source: Natural Earth 1:50m admin_0 map units (public domain), ${SOURCE_URL}
// sha256 ${SHA256}

export interface CountryBox {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/**
 * The boxes, in degrees, an offline map of a country is cut from, by ISO 3166-1 alpha-2 code: one or
 * more per country, from its mainland parts and its separate far-off islands, never crossing the
 * antimeridian (west < east), within latitude +-85.05112878.
 */
export const countryBoxes: Readonly<Record<string, readonly CountryBox[]>> = {
${lines.join("\n")}
};
`;
}

async function main(): Promise<void> {
  const path = process.argv[2];
  const bytes =
    path !== undefined
      ? readFileSync(path)
      : Buffer.from(await (await fetchOk(SOURCE_URL)).arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== SHA256) throw new Error(`sha256 of the source is ${hash}, expected ${SHA256}`);
  const boxes = countryBoxes(JSON.parse(bytes.toString("utf8")));
  writeFileSync(OUTPUT, render(boxes));
  console.log(`Wrote ${Object.keys(boxes).length} countries to ${OUTPUT}`);
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return response;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  await main();
}
