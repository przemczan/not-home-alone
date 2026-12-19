import { isDeepStrictEqual } from "node:util";
import { open, rename, rm, stat, type FileHandle } from "node:fs/promises";
import { dirname } from "node:path";
import {
  bytesToHeader,
  Compression,
  PMTiles,
  tileIdToZxy,
  type DecompressFunc,
  type Header,
} from "pmtiles";
import { LocationError, MapCheckFailed, MapSourceUnavailable } from "../../domain/errors.ts";
import type { MapBuild, MapExtractor, MapExtractPlan, TileBox } from "../../ports/map-file.ts";
import { HttpRangeSource, mapUserAgent, type Fetch } from "./http-range-source.ts";
import { NodeFileSource } from "./node-file-source.ts";
import { decodeDirectory, decompress } from "./pmtiles-reading.ts";
import {
  buildDirectories,
  encodeHeader,
  encodeMetadata,
  EntryList,
  HEADER_BYTES,
  INTERNAL_COMPRESSION,
  type HeaderFields,
} from "./pmtiles-writer.ts";
import { TileRanges } from "./tile-ranges.ts";

/** What a reader fetches first: the header and, in a well-made archive, the root directory. */
const FIRST_READ_BYTES = 16_384;

/** Leaves inside leaves at most this deep, as the `pmtiles` reader follows them. */
const MAX_LEAF_DEPTH = 3;

/** A gap between tiles in the build this small is fetched rather than split into two requests. */
const MERGE_GAP_BYTES = 64 * 1024;

/** One range request fetches at most this much, unless one tile is bigger. */
const RANGE_MAX_BYTES = 4 * 1024 * 1024;

const DEFAULT_CONCURRENCY = 4;

/** Tiles read back from the written file and compared with the bytes the build sent. */
const SAMPLE_TILES = 32;

const MAP_FILE_MODE = 0o600;

export interface PmtilesMapExtractorOptions {
  /** The release's version, sent in the User-Agent. */
  readonly version: string;
  readonly fetch?: Fetch;
  /** Range requests in flight at once. */
  readonly concurrency?: number;
  /** Tries per range request, the first included. */
  readonly attempts?: number;
  /** The wait before the first retry, doubled for each one after. */
  readonly retryDelayMs?: number;
  /** One range request fetches at most this much, unless one tile is bigger; tests make it small. */
  readonly maxRangeBytes?: number;
}

/** The tiles the cut file holds, from the build's directories. */
interface Contents {
  readonly count: number;
  /** Each tile content's offset and length in the build, sorted by offset, each offset once. */
  readonly sourceOffsets: Float64Array;
  readonly lengths: Uint32Array;
  /** Each content's offset in the cut file's tile data, in the same order. */
  readonly offsets: Float64Array;
}

interface Sample {
  readonly tileId: number;
  readonly content: number;
}

/** Everything write needs, kept away from callers, who see only the plan's build and size. */
interface Layout {
  readonly source: HttpRangeSource;
  /** Where the build's tile data starts, which its entries' offsets count from. */
  readonly sourceTileDataOffset: number;
  readonly header: HeaderFields;
  /** Header, root directory, metadata and leaf directories, as they start the file. */
  readonly head: Buffer;
  readonly metadata: unknown;
  /** The cut file's entries, their offsets in its tile data. */
  readonly entries: EntryList;
  readonly contents: Contents;
  readonly samples: readonly Sample[];
}

/**
 * Cuts the boxes out of a Protomaps build by HTTP range requests, inside the Node process
 * (docs/location/maps.md#the-map-file): plan reads only the directories that can hold the boxes'
 * tiles and lays the whole file out, so its size is known before a tile is fetched; write copies
 * the tiles' bytes as they are, in large batched ranges in the build's order, into a `.part`
 * file it checks, then renames into place. Both are pinned to the build plan first answered from.
 */
export class PmtilesMapExtractor implements MapExtractor {
  readonly #userAgent: string;
  readonly #fetch: Fetch;
  readonly #concurrency: number;
  readonly #attempts: number | undefined;
  readonly #retryDelayMs: number | undefined;
  readonly #maxRangeBytes: number;
  /** The plans this extractor made: write takes no other. */
  readonly #layouts = new WeakMap<MapExtractPlan, Layout>();

  constructor(options: PmtilesMapExtractorOptions) {
    this.#userAgent = mapUserAgent(options.version);
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
    this.#attempts = options.attempts;
    this.#retryDelayMs = options.retryDelayMs;
    this.#maxRangeBytes = options.maxRangeBytes ?? RANGE_MAX_BYTES;
  }

  async plan(build: MapBuild, boxes: readonly TileBox[]): Promise<MapExtractPlan> {
    for (const box of boxes) checkBox(box);
    const source = new HttpRangeSource({
      url: build.url,
      fetch: this.#fetch,
      userAgent: this.#userAgent,
      ...(this.#attempts === undefined ? {} : { attempts: this.#attempts }),
      ...(this.#retryDelayMs === undefined ? {} : { retryDelayMs: this.#retryDelayMs }),
    });
    const { header: sourceHeader, first } = await readHeader(source);
    const ranges = TileRanges.ofBoxes(boxes.map((box) => withinZooms(box, sourceHeader)));
    const entries = await asSourceError(async () => {
      const rootEnd = sourceHeader.rootDirectoryOffset + sourceHeader.rootDirectoryLength;
      const rootBytes =
        first.byteLength >= rootEnd
          ? first.slice(sourceHeader.rootDirectoryOffset, rootEnd)
          : (
              await source.getBytes(
                sourceHeader.rootDirectoryOffset,
                sourceHeader.rootDirectoryLength,
              )
            ).data;
      const walk = new DirectoryWalk(source, sourceHeader, ranges, this.#concurrency);
      return joined(await walk.collect(await readDirectory(rootBytes, sourceHeader), Infinity, 0));
    });
    if (entries.count === 0) {
      throw new MapSourceUnavailable("The map build has no tiles in the chosen area.");
    }
    const sourceMetadata = await asSourceError(async () => {
      const { data } = await source.getBytes(
        sourceHeader.jsonMetadataOffset,
        sourceHeader.jsonMetadataLength,
      );
      return JSON.parse(
        new TextDecoder().decode(await decompress(data, sourceHeader.internalCompression)),
      ) as unknown;
    });
    const sampleEntries = sampleIndexes(entries.count);
    const contentOf = new Uint32Array(entries.count);
    const contents = placeContents(entries, contentOf);
    const samples = sampleEntries.map((index, n) => ({
      tileId: entries.tileId(index) + (n % 2 === 0 ? 0 : entries.runLength(index) - 1),
      content: contentOf[index] ?? 0,
    }));
    const directories = buildDirectories(entries);
    const lastContent = contents.count - 1;
    const tileDataLength =
      (contents.offsets[lastContent] ?? 0) + (contents.lengths[lastContent] ?? 0);
    const bounds = boundsOf(boxes, sourceHeader);
    const minZoom = tileIdToZxy(entries.tileId(0))[0];
    const last = entries.count - 1;
    const maxZoom = tileIdToZxy(entries.tileId(last) + entries.runLength(last) - 1)[0];
    const center = {
      centerZoom: minZoom,
      centerLon: (bounds.minLon + bounds.maxLon) / 2,
      centerLat: (bounds.minLat + bounds.maxLat) / 2,
    };
    const metadata = fittedMetadata(sourceMetadata, { ...bounds, ...center, minZoom, maxZoom });
    const metadataBytes = encodeMetadata(metadata);
    const metadataOffset = HEADER_BYTES + directories.root.length;
    const leafOffset = metadataOffset + metadataBytes.length;
    const tileDataOffset = leafOffset + directories.leaves.length;
    const header: HeaderFields = {
      specVersion: 3,
      rootDirectoryOffset: HEADER_BYTES,
      rootDirectoryLength: directories.root.length,
      jsonMetadataOffset: metadataOffset,
      jsonMetadataLength: metadataBytes.length,
      leafDirectoryOffset: leafOffset,
      leafDirectoryLength: directories.leaves.length,
      tileDataOffset,
      tileDataLength,
      numAddressedTiles: addressedTiles(entries),
      numTileEntries: entries.count,
      numTileContents: contents.count,
      clustered: isClustered(entries),
      internalCompression: INTERNAL_COMPRESSION,
      tileCompression: sourceHeader.tileCompression,
      tileType: sourceHeader.tileType,
      minZoom,
      maxZoom,
      ...bounds,
      ...center,
    };
    const head = Buffer.concat([
      encodeHeader(header),
      directories.root,
      metadataBytes,
      directories.leaves,
    ]);
    const plan: MapExtractPlan = Object.freeze({ build, bytes: tileDataOffset + tileDataLength });
    this.#layouts.set(plan, {
      source,
      sourceTileDataOffset: sourceHeader.tileDataOffset,
      header,
      head,
      metadata,
      entries,
      contents,
      samples,
    });
    return plan;
  }

  async write(
    plan: MapExtractPlan,
    path: string,
    onProgress: (bytesDone: number) => void,
  ): Promise<void> {
    const layout = this.#layouts.get(plan);
    if (layout === undefined) throw new Error("This plan wasn't made by this extractor.");
    if (await exists(path)) throw new Error(`A file is at ${path} already.`);
    const partPath = `${path}.part`;
    let handle: FileHandle | undefined;
    let renamed = false;
    try {
      handle = await open(partPath, "w", MAP_FILE_MODE);
      await writeAt(handle, layout.head, 0);
      let done = layout.head.length;
      onProgress(done);
      const sampled = await this.#copyTiles(layout, handle, (bytes) => {
        done += bytes;
        onProgress(done);
      });
      await handle.sync();
      await handle.close();
      handle = undefined;
      await checkFile(partPath, plan.bytes, layout, sampled);
      if (await exists(path)) throw new Error(`A file is at ${path} already.`);
      await rename(partPath, path);
      renamed = true;
      await syncFolder(dirname(path));
    } catch (error) {
      await handle?.close().catch(() => undefined);
      await rm(renamed ? path : partPath, { force: true });
      throw error;
    }
  }

  /**
   * Fetches the tiles in the build's order, contents near each other in one range request, a few
   * requests at a time, and writes each batch where the plan put it. Answers the sampled tiles'
   * bytes as the build sent them.
   */
  async #copyTiles(
    layout: Layout,
    handle: FileHandle,
    onBytes: (bytes: number) => void,
  ): Promise<Map<number, Uint8Array>> {
    const { contents, source, header } = layout;
    const sampled = new Map<number, Uint8Array>();
    const wanted = new Set(layout.samples.map((sample) => sample.content));
    let next = 0;
    const stop = new AbortController();
    const worker = async (): Promise<void> => {
      while (!stop.signal.aborted && next < contents.count) {
        const first = next;
        const batch = batchFrom(contents, first, this.#maxRangeBytes);
        next = batch.end;
        const { data } = await source.getBytes(
          layout.sourceTileDataOffset + batch.sourceStart,
          batch.sourceEnd - batch.sourceStart,
        );
        const fetched = new Uint8Array(data);
        const startOffset = contents.offsets[first] ?? 0;
        const lastIndex = batch.end - 1;
        const out = Buffer.alloc(
          (contents.offsets[lastIndex] ?? 0) + (contents.lengths[lastIndex] ?? 0) - startOffset,
        );
        for (let i = first; i < batch.end; i++) {
          const from = (contents.sourceOffsets[i] ?? 0) - batch.sourceStart;
          const tile = fetched.subarray(from, from + (contents.lengths[i] ?? 0));
          out.set(tile, (contents.offsets[i] ?? 0) - startOffset);
          if (wanted.has(i)) sampled.set(i, tile.slice());
        }
        await writeAt(handle, out, header.tileDataOffset + startOffset);
        onBytes(out.length);
      }
    };
    const results = await Promise.allSettled(
      Array.from({ length: this.#concurrency }, async () => {
        try {
          await worker();
        } catch (error) {
          stop.abort();
          throw error;
        }
      }),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure !== undefined) throw failure.reason;
    return sampled;
  }
}

/**
 * Reads the build's first bytes and checks its header; throws MapSourceUnavailable for anything
 * but PMTiles v3.
 */
async function readHeader(
  source: HttpRangeSource,
): Promise<{ readonly header: Header; readonly first: ArrayBuffer }> {
  const { data } = await source.getBytes(0, FIRST_READ_BYTES);
  const magic = new TextDecoder().decode(new Uint8Array(data, 0, Math.min(7, data.byteLength)));
  if (data.byteLength < HEADER_BYTES || magic !== "PMTiles") {
    throw new MapSourceUnavailable(`${source.getKey()} isn't a PMTiles archive.`);
  }
  const header = bytesToHeader(data);
  if (header.specVersion !== 3) {
    throw new MapSourceUnavailable(
      `${source.getKey()} is PMTiles version ${String(header.specVersion)}, not 3.`,
    );
  }
  return { header, first: data };
}

async function readDirectory(data: ArrayBuffer, header: Header): Promise<EntryList> {
  return decodeDirectory(new Uint8Array(await decompress(data, header.internalCompression)));
}

/** Runs a read of the build, its malformed data answered as MapSourceUnavailable. */
async function asSourceError<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof LocationError) throw error;
    throw new MapSourceUnavailable(`The map build can't be read: ${String(error)}`, {
      cause: error,
    });
  }
}

/**
 * Walks the build's directories in tile id order, fetching only the leaves whose span of ids
 * meets the ranges, a few at a time, and keeps the tile entries clipped to the ranges.
 */
class DirectoryWalk {
  readonly #source: HttpRangeSource;
  readonly #header: Header;
  readonly #ranges: TileRanges;
  readonly #limit: <T>(task: () => Promise<T>) => Promise<T>;

  constructor(source: HttpRangeSource, header: Header, ranges: TileRanges, concurrency: number) {
    this.#source = source;
    this.#header = header;
    this.#ranges = ranges;
    this.#limit = limiter(concurrency);
  }

  /** The kept entries of a directory whose ids end before `spanEnd`, as lists in id order. */
  async collect(directory: EntryList, spanEnd: number, depth: number): Promise<EntryList[]> {
    if (depth > MAX_LEAF_DEPTH) {
      throw new MapSourceUnavailable("The map build's leaf directories nest too deep.");
    }
    const parts: Promise<EntryList[]>[] = [];
    let current = new EntryList();
    for (let i = 0; i < directory.count; i++) {
      const tileId = directory.tileId(i);
      const runLength = directory.runLength(i);
      if (runLength > 0) {
        if (directory.length(i) === 0) continue;
        this.#ranges.forEachWithin(tileId, tileId + runLength, (from, to) => {
          current.pushTiles(from, to - from, directory.offset(i), directory.length(i));
        });
        continue;
      }
      const end = i + 1 < directory.count ? directory.tileId(i + 1) : spanEnd;
      if (!this.#ranges.intersects(tileId, end)) continue;
      parts.push(Promise.resolve([current]));
      current = new EntryList();
      const offset = this.#header.leafDirectoryOffset + directory.offset(i);
      const length = directory.length(i);
      parts.push(
        this.#limit(async () => {
          const { data } = await this.#source.getBytes(offset, length);
          return readDirectory(data, this.#header);
        }).then((leaf) => this.collect(leaf, end, depth + 1)),
      );
    }
    parts.push(Promise.resolve([current]));
    return (await Promise.all(parts)).flat();
  }
}

/** Runs at most `concurrency` tasks at once, the others waiting in turn. */
function limiter(concurrency: number): <T>(task: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (task) => {
    // A finishing task hands its slot straight to the next waiting one, so a caller arriving in
    // between never finds a slot free that is already promised.
    if (running >= concurrency) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next === undefined) running -= 1;
      else next();
    }
  };
}

/** The lists as one, runs split between two of them joined again. */
function joined(lists: readonly EntryList[]): EntryList {
  const entries = new EntryList(lists.reduce((sum, list) => sum + list.count, 0));
  for (const list of lists) {
    for (let i = 0; i < list.count; i++) {
      entries.pushTiles(list.tileId(i), list.runLength(i), list.offset(i), list.length(i));
    }
  }
  return entries;
}

/**
 * Keeps each content of the build once, by its offset there (the same offset is the same bytes),
 * and lays the contents out in the build's order, so write reads and writes straight through;
 * sets each entry's offset to its content's place in the cut file.
 */
function placeContents(entries: EntryList, contentOf: Uint32Array): Contents {
  const sourceOffsets = Float64Array.from({ length: entries.count }, (_, i) => entries.offset(i));
  const order = Uint32Array.from({ length: entries.count }, (_, i) => i);
  order.sort((a, b) => (sourceOffsets[a] ?? 0) - (sourceOffsets[b] ?? 0));
  const uniqueOffsets = new Float64Array(entries.count);
  const lengths = new Uint32Array(entries.count);
  const offsets = new Float64Array(entries.count);
  let count = 0;
  let nextOffset = 0;
  for (const index of order) {
    const sourceOffset = sourceOffsets[index] ?? 0;
    if (count === 0 || sourceOffset !== uniqueOffsets[count - 1]) {
      uniqueOffsets[count] = sourceOffset;
      lengths[count] = entries.length(index);
      offsets[count] = nextOffset;
      nextOffset += entries.length(index);
      count += 1;
    }
    entries.setOffset(index, offsets[count - 1] ?? 0);
    contentOf[index] = count - 1;
  }
  return {
    count,
    sourceOffsets: uniqueOffsets.slice(0, count),
    lengths: lengths.slice(0, count),
    offsets: offsets.slice(0, count),
  };
}

/** The contents from `first` that one range request fetches: near each other, a few MB at most. */
function batchFrom(
  contents: Contents,
  first: number,
  maxBytes: number,
): { readonly end: number; readonly sourceStart: number; readonly sourceEnd: number } {
  const sourceStart = contents.sourceOffsets[first] ?? 0;
  let sourceEnd = sourceStart + (contents.lengths[first] ?? 0);
  let end = first + 1;
  while (end < contents.count) {
    const start = contents.sourceOffsets[end] ?? 0;
    const tileEnd = Math.max(sourceEnd, start + (contents.lengths[end] ?? 0));
    if (start - sourceEnd > MERGE_GAP_BYTES || tileEnd - sourceStart > maxBytes) break;
    sourceEnd = tileEnd;
    end += 1;
  }
  return { end, sourceStart, sourceEnd };
}

/** Whether each entry's data follows the data before it or points back at it, as the spec says. */
function isClustered(entries: EntryList): boolean {
  let end = 0;
  for (let i = 0; i < entries.count; i++) {
    if (entries.offset(i) === end) end += entries.length(i);
    else if (entries.offset(i) > end) return false;
  }
  return true;
}

function addressedTiles(entries: EntryList): number {
  let sum = 0;
  for (let i = 0; i < entries.count; i++) sum += entries.runLength(i);
  return sum;
}

/** Up to SAMPLE_TILES entries spread over the file, the first and last among them. */
function sampleIndexes(count: number): number[] {
  const samples = Math.min(SAMPLE_TILES, count);
  if (samples === 1) return [0];
  return [
    ...new Set(
      Array.from({ length: samples }, (_, n) => Math.round((n * (count - 1)) / (samples - 1))),
    ),
  ];
}

function checkBox(box: TileBox): void {
  const degrees = [box.west, box.south, box.east, box.north];
  const valid =
    degrees.every(Number.isFinite) &&
    box.west >= -180 &&
    box.east <= 180 &&
    box.west <= box.east &&
    box.south >= -90 &&
    box.north <= 90 &&
    box.south <= box.north &&
    Number.isInteger(box.minZoom) &&
    Number.isInteger(box.maxZoom) &&
    box.minZoom >= 0 &&
    box.minZoom <= box.maxZoom;
  if (!valid) throw new RangeError(`Not a tile box: ${JSON.stringify(box)}`);
}

/** The box's zooms within the build's, so a box never asks for zooms the build hasn't. */
function withinZooms(box: TileBox, header: Header): TileBox {
  return {
    ...box,
    minZoom: Math.max(box.minZoom, header.minZoom),
    maxZoom: Math.min(box.maxZoom, header.maxZoom),
  };
}

interface Bounds {
  readonly minLon: number;
  readonly minLat: number;
  readonly maxLon: number;
  readonly maxLat: number;
}

/** The boxes' union, within the build's own bounds. */
function boundsOf(boxes: readonly TileBox[], header: Header): Bounds {
  return {
    minLon: Math.max(header.minLon, Math.min(...boxes.map((box) => box.west))),
    minLat: Math.max(header.minLat, Math.min(...boxes.map((box) => box.south))),
    maxLon: Math.min(header.maxLon, Math.max(...boxes.map((box) => box.east))),
    maxLat: Math.min(header.maxLat, Math.max(...boxes.map((box) => box.north))),
  };
}

/**
 * The build's metadata with the TileJSON-style fields it has (bounds, center, minzoom, maxzoom)
 * set to the cut, each in the form it came in; Protomaps builds have none of them today.
 */
function fittedMetadata(
  metadata: unknown,
  cut: Bounds & {
    centerLon: number;
    centerLat: number;
    centerZoom: number;
    minZoom: number;
    maxZoom: number;
  },
): unknown {
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return metadata;
  const fitted: Record<string, unknown> = { ...metadata };
  const bounds = [cut.minLon, cut.minLat, cut.maxLon, cut.maxLat];
  const center = [cut.centerLon, cut.centerLat, cut.centerZoom];
  if ("bounds" in fitted) fitted["bounds"] = sameForm(fitted["bounds"], bounds);
  if ("center" in fitted) fitted["center"] = sameForm(fitted["center"], center);
  if ("minzoom" in fitted) fitted["minzoom"] = sameForm(fitted["minzoom"], cut.minZoom);
  if ("maxzoom" in fitted) fitted["maxzoom"] = sameForm(fitted["maxzoom"], cut.maxZoom);
  return fitted;
}

function sameForm(was: unknown, value: number | number[]): unknown {
  if (typeof was !== "string") return value;
  return Array.isArray(value) ? value.join(",") : String(value);
}

/**
 * Reads the written file back with the `pmtiles` reader: its size, its header, every directory
 * entry against the plan, its metadata, and the sampled tiles byte for byte against the build.
 */
async function checkFile(
  path: string,
  bytes: number,
  layout: Layout,
  sampled: Map<number, Uint8Array>,
): Promise<void> {
  const size = (await stat(path)).size;
  if (size !== bytes) fail(`it is ${String(size)} bytes, not ${String(bytes)}`);
  const file = await NodeFileSource.open(path);
  try {
    const reader = new PMTiles(file, undefined, decompressAsRead);
    const header = await reader.getHeader().catch((error: unknown) => fail(String(error)));
    const expected = layout.header;
    for (const field of HEADER_CHECKED_FIELDS) {
      if (header[field] !== expected[field]) fail(`its header's ${field} is wrong`);
    }
    await checkEntries(file, header, layout.entries);
    const metadata = await reader.getMetadata().catch((error: unknown) => fail(String(error)));
    if (!isDeepStrictEqual(metadata, layout.metadata)) fail("its metadata is wrong");
    for (const sample of layout.samples) {
      const [z, x, y] = tileIdToZxy(sample.tileId);
      const tile = await reader.getZxy(z, x, y).catch((error: unknown) => fail(String(error)));
      const sent = sampled.get(sample.content);
      const want = sent === undefined ? undefined : await asRead(sent, expected.tileCompression);
      if (tile === undefined || want === undefined || !Buffer.from(tile.data).equals(want)) {
        fail(`tile ${String(z)}/${String(x)}/${String(y)} differs from the build's`);
      }
    }
  } finally {
    await file.close();
  }
}

/**
 * The `pmtiles` reader decompresses tiles too, by the same function as directories; tiles in a
 * compression this module doesn't read are compared as they are.
 */
const decompressAsRead: DecompressFunc = (buffer, compression) =>
  compression === Compression.Brotli || compression === Compression.Zstd
    ? Promise.resolve(buffer)
    : decompress(buffer, compression);

async function asRead(tile: Uint8Array, compression: Compression): Promise<Buffer> {
  return Buffer.from(await decompressAsRead(new Uint8Array(tile).buffer, compression));
}

function fail(what: string): never {
  throw new MapCheckFailed(`The written map file failed its check: ${what}.`);
}

const HEADER_CHECKED_FIELDS = [
  "specVersion",
  "rootDirectoryOffset",
  "rootDirectoryLength",
  "jsonMetadataOffset",
  "jsonMetadataLength",
  "leafDirectoryOffset",
  "leafDirectoryLength",
  "tileDataOffset",
  "tileDataLength",
  "numAddressedTiles",
  "numTileEntries",
  "numTileContents",
  "clustered",
  "internalCompression",
  "tileCompression",
  "tileType",
  "minZoom",
  "maxZoom",
  "centerZoom",
] as const satisfies readonly (keyof Header)[];

/** Decodes every directory of the written file and compares its tile entries with the plan's. */
async function checkEntries(
  file: NodeFileSource,
  header: Header,
  planned: EntryList,
): Promise<void> {
  let index = 0;
  const visit = async (offset: number, length: number, depth: number): Promise<void> => {
    if (depth > MAX_LEAF_DEPTH) fail("its leaf directories nest too deep");
    const { data } = await file.getBytes(offset, length);
    const directory = await readDirectory(data, header).catch((error: unknown) =>
      fail(String(error)),
    );
    for (let i = 0; i < directory.count; i++) {
      if (directory.runLength(i) === 0) {
        await visit(
          header.leafDirectoryOffset + directory.offset(i),
          directory.length(i),
          depth + 1,
        );
        continue;
      }
      const same =
        index < planned.count &&
        directory.tileId(i) === planned.tileId(index) &&
        directory.runLength(i) === planned.runLength(index) &&
        directory.offset(i) === planned.offset(index) &&
        directory.length(i) === planned.length(index);
      if (!same) fail(`its directory entry ${String(index)} is wrong`);
      index += 1;
    }
  };
  await visit(header.rootDirectoryOffset, header.rootDirectoryLength, 0);
  if (index !== planned.count)
    fail(`it has ${String(index)} tile entries, not ${String(planned.count)}`);
}

async function writeAt(handle: FileHandle, bytes: Uint8Array, position: number): Promise<void> {
  let written = 0;
  while (written < bytes.length) {
    const result = await handle.write(bytes, written, bytes.length - written, position + written);
    written += result.bytesWritten;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

/** Makes the rename into the folder survive a power loss. */
async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
