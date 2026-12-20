import { gzipSync } from "node:zlib";
import { Compression, TileType, zxyToTileId } from "pmtiles";
import {
  buildDirectories,
  encodeHeader,
  encodeMetadata,
  EntryList,
  HEADER_BYTES,
  INTERNAL_COMPRESSION,
} from "./pmtiles-writer.ts";

// A small world build for the tests: every tile of zooms 0–7 (21,845, so the directories need
// leaves), most with bytes of their own, some sharing bytes with others (runs and repeats).

export const FIXTURE_MAX_ZOOM = 7;

export const FIXTURE_METADATA = {
  name: "Fixture Basemap",
  version: "4.15.2",
  bounds: "-180,-85.0511287,180,85.0511287",
  vector_layers: [{ id: "earth", fields: {} }],
  "planetiler:osm:osmosisreplicationtime": "2026-12-18T04:00:00Z",
};

/** Tiles at zoom 7 in every fourth column are all "sea": the same bytes, stored once. */
const SEA_CONTENT = "sea tile, the same bytes everywhere";
const SEA = gzipSync(SEA_CONTENT);
/** Tiles at zoom 6 in the top rows are all "ice", stored once too, after the first ice tile. */
const ICE_CONTENT = "ice tile";
const ICE = gzipSync(ICE_CONTENT);

/** What the fixture holds for a tile before gzip; every tile has some. */
export function fixtureTileContent(z: number, x: number, y: number): string {
  if (z === 7 && x % 4 === 0) return SEA_CONTENT;
  if (z === 6 && y < 4) return ICE_CONTENT;
  // Lengths vary, so the directory's lengths don't compress away.
  const padding = "#".repeat(((x * 31 + y * 17 + z * 7) % 53) + 1);
  return `tile ${String(z)}/${String(x)}/${String(y)} ${padding}`;
}

// Gzipping every tile is most of a fixture's cost, so each tile is gzipped once per test file.
const gzippedTiles = new Map<number, Buffer>();

/** The bytes the fixture holds for a tile, gzipped as its header says. */
export function fixtureTile(z: number, x: number, y: number): Buffer {
  const content = fixtureTileContent(z, x, y);
  if (content === SEA_CONTENT) return SEA;
  if (content === ICE_CONTENT) return ICE;
  const tileId = zxyToTileId(z, x, y);
  let bytes = gzippedTiles.get(tileId);
  if (bytes === undefined) {
    bytes = gzipSync(content);
    gzippedTiles.set(tileId, bytes);
  }
  return bytes;
}

export interface Fixture {
  readonly bytes: Buffer;
  readonly tileCount: number;
}

/** Writes the fixture as a clustered PMTiles v3 archive, its tiles in tile id order. */
export function buildFixture(options: { readonly metadata?: unknown } = {}): Fixture {
  const tiles: ArchiveTile[] = [];
  for (let z = 0; z <= FIXTURE_MAX_ZOOM; z++) {
    for (let x = 0; x < 2 ** z; x++) {
      for (let y = 0; y < 2 ** z; y++) tiles.push({ z, x, y, bytes: fixtureTile(z, x, y) });
    }
  }
  return buildArchive(tiles, {
    metadata: options.metadata ?? FIXTURE_METADATA,
    shared: (bytes) => bytes === SEA || bytes === ICE,
  });
}

export interface ArchiveTile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly bytes: Buffer;
}

/**
 * Writes the tiles as a clustered PMTiles v3 archive, its tiles in tile id order and its zooms the
 * tiles' own; tiles whose bytes are `shared` (the same Buffer) are stored once.
 */
export function buildArchive(
  given: readonly ArchiveTile[],
  options: {
    readonly metadata?: unknown;
    readonly shared?: (bytes: Buffer) => boolean;
    readonly tileCompression?: Compression;
  } = {},
): Fixture {
  const tiles = given
    .map((tile) => ({ tileId: zxyToTileId(tile.z, tile.x, tile.y), bytes: tile.bytes }))
    .toSorted((a, b) => a.tileId - b.tileId);
  const entries = new EntryList();
  const shared = new Map<Buffer, number>();
  const data: Buffer[] = [];
  let dataLength = 0;
  for (const tile of tiles) {
    const isShared = options.shared?.(tile.bytes) ?? false;
    let offset = isShared ? shared.get(tile.bytes) : undefined;
    if (offset === undefined) {
      offset = dataLength;
      data.push(tile.bytes);
      dataLength += tile.bytes.length;
      if (isShared) shared.set(tile.bytes, offset);
    }
    entries.pushTiles(tile.tileId, 1, offset, tile.bytes.length);
  }
  const directories = buildDirectories(entries);
  const metadata = encodeMetadata(options.metadata ?? FIXTURE_METADATA);
  const metadataOffset = HEADER_BYTES + directories.root.length;
  const leafOffset = metadataOffset + metadata.length;
  const tileDataOffset = leafOffset + directories.leaves.length;
  const minZoom = given.reduce((min, tile) => Math.min(min, tile.z), Infinity);
  const maxZoom = given.reduce((max, tile) => Math.max(max, tile.z), 0);
  const header = encodeHeader({
    specVersion: 3,
    rootDirectoryOffset: HEADER_BYTES,
    rootDirectoryLength: directories.root.length,
    jsonMetadataOffset: metadataOffset,
    jsonMetadataLength: metadata.length,
    leafDirectoryOffset: leafOffset,
    leafDirectoryLength: directories.leaves.length,
    tileDataOffset,
    tileDataLength: dataLength,
    numAddressedTiles: tiles.length,
    numTileEntries: entries.count,
    numTileContents: data.length,
    clustered: true,
    internalCompression: INTERNAL_COMPRESSION,
    tileCompression: options.tileCompression ?? Compression.Gzip,
    tileType: TileType.Mvt,
    minZoom,
    maxZoom,
    minLon: -180,
    minLat: -85.0511287,
    maxLon: 180,
    maxLat: 85.0511287,
    centerZoom: 0,
    centerLon: 0,
    centerLat: 0,
  });
  return {
    bytes: Buffer.concat([header, directories.root, metadata, directories.leaves, ...data]),
    tileCount: tiles.length,
  };
}

export interface FakeArchiveServer {
  readonly fetch: typeof fetch;
  /** Every request's URL and headers, in order. */
  readonly requests: { readonly url: string; readonly headers: Headers }[];
  etag: string;
  /** Answers the next requests with this status instead, each one using one up. */
  failures: number[];
  /** Runs before each answer, with the count of requests so far. */
  beforeAnswer: (count: number) => void;
}

/** Serves the bytes by range request with an ETag, as build.protomaps.com does. */
export function fakeArchiveServer(bytes: Uint8Array, url: string): FakeArchiveServer {
  const server: FakeArchiveServer = {
    requests: [],
    etag: '"build-1"',
    failures: [],
    beforeAnswer: () => undefined,
    fetch: (input, init) => {
      const requestUrl = input instanceof Request ? input.url : String(input);
      const headers = new Headers(init?.headers);
      server.requests.push({ url: requestUrl, headers });
      server.beforeAnswer(server.requests.length);
      if (requestUrl !== url) return Promise.resolve(new Response("Not found", { status: 404 }));
      const failure = server.failures.shift();
      if (failure !== undefined) return Promise.resolve(new Response("Busy", { status: failure }));
      const ifMatch = headers.get("If-Match");
      if (ifMatch !== null && ifMatch !== server.etag) {
        return Promise.resolve(new Response(null, { status: 412 }));
      }
      const range = /^bytes=(\d+)-(\d+)$/.exec(headers.get("Range") ?? "");
      if (range === null) {
        return Promise.resolve(
          new Response(new Uint8Array(bytes), { status: 200, headers: { ETag: server.etag } }),
        );
      }
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), bytes.length - 1);
      return Promise.resolve(
        new Response(bytes.slice(start, end + 1), {
          status: 206,
          headers: {
            ETag: server.etag,
            "Content-Range": `bytes ${String(start)}-${String(end)}/${String(bytes.length)}`,
          },
        }),
      );
    },
  };
  return server;
}
