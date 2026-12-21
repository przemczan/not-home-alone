import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { VectorTile, type VectorTileFeature, type VectorTileLayer } from "@mapbox/vector-tile";
import type BetterSqlite3 from "better-sqlite3";
import { PbfReader } from "pbf";
import {
  areaOf,
  asksForHouseNumber,
  kindOfNamedPlace,
  normalisedName,
  wordsOf,
  type AddressKind,
  type FoundAddress,
} from "../../domain/address-search.ts";
import type { WalkedTile } from "./pmtiles-tile-walk.ts";

/**
 * The name index of the family's map file, a Protomaps basemap v4 extract
 * (https://docs.protomaps.com/basemaps/layers), for address search
 * (docs/location/places.md#address-search): streets from `roads`, towns and districts from
 * `places`, named places from `pois`, and the address points of `buildings` (`kind` address,
 * `addr_housenumber`) where the file has them, which is zoom 15 only. An address point carries no
 * street, so it takes the nearest named road's. Two FTS5 tables in their own SQLite file hold the
 * names and their areas, normalised as the domain compares them: one for addresses, searched only
 * when the words typed hold a house number, and one for the rest.
 */

const gunzipAsync = promisify(gunzip);

/** Roads people live on and look for: not railways, ferries, lifts, piers or runways. */
const ROAD_KINDS: ReadonlySet<string> = new Set(["highway", "major_road", "minor_road", "path"]);
const DISTRICT_KINDS: ReadonlySet<string> = new Set(["neighbourhood", "macrohood"]);
const TOWN_KINDS: ReadonlySet<string> = new Set(["locality"]);
/** A district's label stands at its middle; 1.5 km reaches it from most of its streets. */
const DISTRICT_WITHIN_M = 1_500;
/** A town's label: 5 km reaches past a town's edge, if not a city's. */
const TOWN_WITHIN_M = 5_000;
/** An address point takes the street of a named road this near; a house stands by its street. */
const STREET_WITHIN_M = 60;
/** Area labels are kept in cells of a zoom 11 tile, at least 6 km across up to 70°. */
const AREA_CELL_ZOOM = 11;
/** The equatorial circumference the Web Mercator tiles are drawn on, in metres. */
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
/** Candidates read from each table before the best are picked. */
const CANDIDATES = 200;
/** Rows written in one transaction: a few tiles' worth, so a request waits a moment at most. */
const ROWS_PER_TRANSACTION = 2_000;

/** The name's words and the area's, so a town typed narrows a common street name. */
const COLUMNS = [
  "words",
  "area_words",
  ...["name", "area", "kind", "latitude", "longitude"].map((column) => `${column} UNINDEXED`),
].join(", ");
/** Unicode61 as the domain normalises: its words are already lower case without accents. */
const TOKENIZE = "tokenize = 'unicode61 remove_diacritics 0'";
/** A word found in the name counts ten times one found in the area, so names come first. */
const RANK = "bm25(10.0, 1.0)";

/** Makes the index's tables in an empty database. */
export function createAddressIndex(db: BetterSqlite3.Database): void {
  db.exec(`
    CREATE VIRTUAL TABLE names USING fts5(${COLUMNS}, ${TOKENIZE});
    CREATE VIRTUAL TABLE addresses USING fts5(${COLUMNS}, ${TOKENIZE});
    INSERT INTO names(names, rank) VALUES ('rank', '${RANK}');
    INSERT INTO addresses(addresses, rank) VALUES ('rank', '${RANK}');
    CREATE TABLE streets_seen (key TEXT PRIMARY KEY) WITHOUT ROWID;
  `);
}

/**
 * The index's names that match the words typed, as candidates for the domain to rank: each word
 * the start of a word of the name or its area, and one at least of the name. Addresses only when a
 * word is a house number. The words are normalised to letters and digits, so none can be read as
 * FTS5 syntax.
 */
export function searchAddressIndex(
  db: BetterSqlite3.Database,
  words: string,
): readonly FoundAddress[] {
  const queryWords = wordsOf(normalisedName(words));
  if (queryWords.length === 0) return [];
  const phrases = queryWords.map((word) => `"${word}"*`);
  const match = `${phrases.join(" ")} AND words : (${phrases.join(" OR ")})`;
  const tables = asksForHouseNumber(queryWords) ? ["addresses", "names"] : ["names"];
  return tables.flatMap((table) =>
    db
      .prepare<[string, number], FoundAddress>(
        `SELECT name, area, kind, latitude, longitude FROM ${table}
         WHERE ${table} MATCH ? ORDER BY rank LIMIT ?`,
      )
      .all(match, CANDIDATES),
  );
}

/** What a build reads: the map file's tiles at its highest zoom, walked as often as asked. */
export type TileWalk = () => AsyncIterable<WalkedTile>;

/**
 * Fills the empty index from the tiles: a first walk gathers the towns and districts, which name
 * each result's area; a second the streets, one per name and town, the named places and the
 * address points. Each tile is read, used and let go, so memory holds the area labels and one
 * tile. Stops early, leaving the index half built, when `stop` says so.
 */
export async function buildAddressIndex(
  db: BetterSqlite3.Database,
  walk: TileWalk,
  options: { readonly stop?: () => boolean } = {},
): Promise<"built" | "stopped"> {
  const stop = options.stop ?? (() => false);
  const areas = new AreaLabels();
  for await (const tile of walk()) {
    if (stop()) return "stopped";
    const decoded = await decodedTile(tile);
    if (decoded !== undefined) areas.gather(decoded);
  }
  const writer = new IndexWriter(db);
  try {
    for (const label of areas.all()) {
      const town = TOWN_KINDS.has(label.kind) ? null : areas.townNear(label)?.name;
      writer.name({ ...label, kind: "area", area: areaOf([town], label.name) });
    }
    for await (const tile of walk()) {
      if (stop()) return "stopped";
      const decoded = await decodedTile(tile);
      if (decoded !== undefined) indexTile(decoded, areas, writer);
    }
  } finally {
    writer.flush();
  }
  db.exec("DROP TABLE streets_seen");
  db.exec("INSERT INTO names(names) VALUES ('optimize')");
  db.exec("INSERT INTO addresses(addresses) VALUES ('optimize')");
  return "built";
}

interface DecodedTile {
  readonly at: WalkedTile;
  readonly tile: VectorTile;
}

async function decodedTile(at: WalkedTile): Promise<DecodedTile | undefined> {
  try {
    const bytes = at.compression === "gzip" ? await gunzipAsync(at.bytes) : at.bytes;
    return { at, tile: new VectorTile(new PbfReader(bytes)) };
  } catch {
    // One broken tile leaves its names out, not the whole index.
    return undefined;
  }
}

interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

interface AreaLabel extends Point {
  readonly name: string;
  readonly kind: string;
}

/** The towns' and districts' labels, in cells, to name the area around a point. */
class AreaLabels {
  readonly #cells = new Map<string, AreaLabel[]>();

  gather({ at, tile }: DecodedTile): void {
    eachNamed(tile.layers["places"], (feature, name, kind) => {
      if (!TOWN_KINDS.has(kind) && !DISTRICT_KINDS.has(kind)) return;
      const point = pointInside(at, feature);
      if (point === undefined) return;
      const key = cellKey(cellOf(point));
      const cell = this.#cells.get(key) ?? [];
      cell.push({ ...point, name, kind });
      this.#cells.set(key, cell);
    });
  }

  *all(): Iterable<AreaLabel> {
    for (const cell of this.#cells.values()) yield* cell;
  }

  townNear(point: Point): AreaLabel | undefined {
    return this.#nearest(point, TOWN_KINDS, TOWN_WITHIN_M);
  }

  /** "Śródmieście, Warszawa": the nearest district and town, and the town alone. */
  areaAt(point: Point): { readonly area: string | null; readonly town: string | null } {
    const town = this.townNear(point)?.name ?? null;
    const district = this.#nearest(point, DISTRICT_KINDS, DISTRICT_WITHIN_M)?.name ?? null;
    return { area: areaOf([district, town]), town };
  }

  #nearest(point: Point, kinds: ReadonlySet<string>, withinM: number): AreaLabel | undefined {
    const { x, y } = cellOf(point);
    let found: AreaLabel | undefined;
    let foundM = withinM;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const label of this.#cells.get(cellKey({ x: x + dx, y: y + dy })) ?? []) {
          if (!kinds.has(label.kind)) continue;
          const distanceM = metresBetween(point, label);
          if (distanceM <= foundM) {
            found = label;
            foundM = distanceM;
          }
        }
      }
    }
    return found;
  }
}

function cellOf(point: Point): { readonly x: number; readonly y: number } {
  const [x, y] = worldTile(point, AREA_CELL_ZOOM);
  return { x: Math.floor(x), y: Math.floor(y) };
}

function cellKey(cell: { readonly x: number; readonly y: number }): string {
  return `${String(cell.x)}/${String(cell.y)}`;
}

interface NamedRoad {
  readonly name: string;
  readonly lines: readonly (readonly Pixel[])[];
}

/** One tile's streets, named places and address points, into the index. */
function indexTile({ at, tile }: DecodedTile, areas: AreaLabels, writer: IndexWriter): void {
  const roads: NamedRoad[] = [];
  eachNamed(tile.layers["roads"], (feature, name, kind) => {
    if (!ROAD_KINDS.has(kind)) return;
    const lines = feature.loadGeometry();
    roads.push({ name, lines });
    const point = middleInside(at, feature.extent, lines);
    if (point === undefined) return;
    const { area, town } = areas.areaAt(point);
    // One street per name and town: its many segments, and the tiles it crosses, are one result.
    if (!writer.firstStreet(`${normalisedName(name)}\u0000${town ?? ""}`)) return;
    writer.name({ name, area, kind: "street", ...point });
  });
  eachNamed(tile.layers["pois"], (feature, name, kind) => {
    const point = pointInside(at, feature);
    if (point === undefined) return;
    writer.name({ name, area: areas.areaAt(point).area, kind: kindOfNamedPlace([kind]), ...point });
  });
  const buildings = tile.layers["buildings"];
  if (buildings === undefined) return;
  for (let index = 0; index < buildings.length; index++) {
    const feature = buildings.feature(index);
    const number = feature.properties["addr_housenumber"];
    if (feature.properties["kind"] !== "address" || number === undefined || number === "") continue;
    const point = pointInside(at, feature);
    if (point === undefined) continue;
    const { area, town } = areas.areaAt(point);
    // A village without street names numbers its houses by the village.
    const street = streetNear(feature, buildings, roads, metresPerTile(at, point)) ?? town;
    if (street === null) continue;
    writer.address({ name: `${street} ${String(number)}`, area, kind: "address", ...point });
  }
}

/** The named features of a layer, with their name and kind; none for a missing layer. */
function eachNamed(
  layer: VectorTileLayer | undefined,
  each: (feature: VectorTileFeature, name: string, kind: string) => void,
): void {
  if (layer === undefined) return;
  for (let index = 0; index < layer.length; index++) {
    const feature = layer.feature(index);
    const { name, kind } = feature.properties;
    if (typeof name !== "string" || name === "" || typeof kind !== "string") continue;
    each(feature, name, kind);
  }
}

interface Pixel {
  readonly x: number;
  readonly y: number;
}

/**
 * A point feature's position, when it lies inside the tile: a tile's buffer repeats its
 * neighbours' edges, whose own tile gives them once.
 */
function pointInside(at: WalkedTile, feature: VectorTileFeature): Point | undefined {
  const first = feature.loadGeometry()[0]?.[0];
  return first === undefined ? undefined : positionInside(at, feature.extent, first);
}

/** A road's middle vertex, else any inside the tile. */
function middleInside(
  at: WalkedTile,
  extent: number,
  lines: readonly (readonly Pixel[])[],
): Point | undefined {
  const line = lines[0] ?? [];
  const middle = line[Math.floor(line.length / 2)];
  const inside = middle === undefined ? undefined : positionInside(at, extent, middle);
  if (inside !== undefined) return inside;
  for (const pixel of line) {
    const found = positionInside(at, extent, pixel);
    if (found !== undefined) return found;
  }
  return undefined;
}

function positionInside(at: WalkedTile, extent: number, pixel: Pixel): Point | undefined {
  if (pixel.x < 0 || pixel.y < 0 || pixel.x >= extent || pixel.y >= extent) return undefined;
  const tiles = 2 ** at.z;
  const fx = (at.x + pixel.x / extent) / tiles;
  const fy = (at.y + pixel.y / extent) / tiles;
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI,
    longitude: fx * 360 - 180,
  };
}

/** The name of the nearest named road within {@link STREET_WITHIN_M} of the address point. */
function streetNear(
  feature: VectorTileFeature,
  layer: VectorTileLayer,
  roads: readonly NamedRoad[],
  tileM: number,
): string | undefined {
  const point = feature.loadGeometry()[0]?.[0];
  if (point === undefined) return undefined;
  const withinPx = (STREET_WITHIN_M / tileM) * layer.extent;
  let found: string | undefined;
  let foundPx = withinPx;
  for (const road of roads) {
    for (const line of road.lines) {
      for (let index = 0; index < line.length; index++) {
        const start = line[index];
        if (start === undefined) continue;
        const distance = distanceToSegment(point, start, line[index + 1] ?? start);
        if (distance <= foundPx) {
          found = road.name;
          foundPx = distance;
        }
      }
    }
  }
  return found;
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

function metresPerTile(at: WalkedTile, point: Point): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((point.latitude * Math.PI) / 180)) / 2 ** at.z;
}

/** The point's place across the world at zoom `z`, in tiles. */
function worldTile(point: Point, z: number): [number, number] {
  const tiles = 2 ** z;
  const radians = (point.latitude * Math.PI) / 180;
  return [
    ((point.longitude + 180) / 360) * tiles,
    ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * tiles,
  ];
}

/** Near enough for a few kilometres: the earth as flat around the points. */
function metresBetween(a: Point, b: Point): number {
  const latitude = (((a.latitude + b.latitude) / 2) * Math.PI) / 180;
  const dx = (b.longitude - a.longitude) * 111_320 * Math.cos(latitude);
  const dy = (b.latitude - a.latitude) * 110_574;
  return Math.hypot(dx, dy);
}

interface IndexRow extends Point {
  readonly name: string;
  readonly area: string | null;
  readonly kind: AddressKind;
}

/** Writes the rows in transactions of {@link ROWS_PER_TRANSACTION}. */
class IndexWriter {
  readonly #db: BetterSqlite3.Database;
  readonly #names: BetterSqlite3.Statement;
  readonly #addresses: BetterSqlite3.Statement;
  readonly #seen: BetterSqlite3.Statement;
  #pending = 0;

  constructor(db: BetterSqlite3.Database) {
    this.#db = db;
    const insert = (table: string): BetterSqlite3.Statement =>
      db.prepare(
        `INSERT INTO ${table} (words, area_words, name, area, kind, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
    this.#names = insert("names");
    this.#addresses = insert("addresses");
    this.#seen = db.prepare("INSERT OR IGNORE INTO streets_seen (key) VALUES (?)");
  }

  /** Whether the street's key is new; marks it seen. */
  firstStreet(key: string): boolean {
    this.#begin();
    return this.#seen.run(key).changes === 1;
  }

  name(row: IndexRow): void {
    this.#write(this.#names, row);
  }

  address(row: IndexRow): void {
    this.#write(this.#addresses, row);
  }

  flush(): void {
    if (this.#db.inTransaction) this.#db.exec("COMMIT");
    this.#pending = 0;
  }

  #write(statement: BetterSqlite3.Statement, row: IndexRow): void {
    const words = normalisedName(row.name);
    if (words === "") return;
    this.#begin();
    statement.run(
      words,
      normalisedName(row.area ?? ""),
      row.name,
      row.area,
      row.kind,
      row.latitude,
      row.longitude,
    );
    this.#pending += 1;
    if (this.#pending >= ROWS_PER_TRANSACTION) this.flush();
  }

  #begin(): void {
    if (!this.#db.inTransaction) this.#db.exec("BEGIN");
  }
}
