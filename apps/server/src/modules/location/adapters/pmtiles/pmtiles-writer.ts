import { gzipSync } from "node:zlib";
import { Compression, type Header } from "pmtiles";

/**
 * PMTiles v3 encoding (https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md): the
 * header, the directories and the metadata, laid out as the reference writer lays them out.
 */

export const HEADER_BYTES = 127;

/** Readers fetch the first 16 KiB at once, so the header and the root directory fit in them. */
export const ROOT_BYTES_MAX = 16_384 - HEADER_BYTES;

/**
 * Directory entries in columns, so millions of them stay compact. A tile entry has a run length
 * of 1 or more; a leaf entry 0, its offset and length then pointing into the leaf directories.
 */
export class EntryList {
  #tileIds: Float64Array;
  #runLengths: Uint32Array;
  #offsets: Float64Array;
  #lengths: Uint32Array;
  #count = 0;

  constructor(capacity = 1024) {
    const size = Math.max(capacity, 16);
    this.#tileIds = new Float64Array(size);
    this.#runLengths = new Uint32Array(size);
    this.#offsets = new Float64Array(size);
    this.#lengths = new Uint32Array(size);
  }

  get count(): number {
    return this.#count;
  }

  tileId(index: number): number {
    return this.#tileIds[index] ?? 0;
  }

  runLength(index: number): number {
    return this.#runLengths[index] ?? 0;
  }

  offset(index: number): number {
    return this.#offsets[index] ?? 0;
  }

  length(index: number): number {
    return this.#lengths[index] ?? 0;
  }

  setOffset(index: number, offset: number): void {
    this.#offsets[index] = offset;
  }

  push(tileId: number, runLength: number, offset: number, length: number): void {
    if (this.#count === this.#tileIds.length) this.#grow();
    const index = this.#count;
    this.#tileIds[index] = tileId;
    this.#runLengths[index] = runLength;
    this.#offsets[index] = offset;
    this.#lengths[index] = length;
    this.#count += 1;
  }

  /**
   * Adds a tile entry, or lengthens the last one into a run when the tile follows it with the
   * same bytes, as the spec's run-length entries have it.
   */
  pushTiles(tileId: number, runLength: number, offset: number, length: number): void {
    const last = this.#count - 1;
    if (
      last >= 0 &&
      this.runLength(last) > 0 &&
      this.tileId(last) + this.runLength(last) === tileId &&
      this.offset(last) === offset &&
      this.length(last) === length
    ) {
      this.#runLengths[last] = this.runLength(last) + runLength;
      return;
    }
    this.push(tileId, runLength, offset, length);
  }

  #grow(): void {
    const size = this.#tileIds.length * 2;
    this.#tileIds = grown(this.#tileIds, new Float64Array(size));
    this.#runLengths = grown(this.#runLengths, new Uint32Array(size));
    this.#offsets = grown(this.#offsets, new Float64Array(size));
    this.#lengths = grown(this.#lengths, new Uint32Array(size));
  }
}

function grown<T extends Float64Array | Uint32Array>(from: T, to: T): T {
  to.set(from);
  return to;
}

/** The directories of an archive: the root, and the leaves it points into (empty for none). */
export interface Directories {
  readonly root: Buffer;
  readonly leaves: Buffer;
}

/**
 * Lays the entries out as the reference writer does (go-pmtiles `optimizeDirectories`): all in
 * the root when it fits, else leaves of `max(4096, n / 3500)` entries, grown by a fifth until the
 * root of leaf pointers fits.
 */
export function buildDirectories(entries: EntryList): Directories {
  if (entries.count < 16_384) {
    const root = serializeDirectory(entries, 0, entries.count);
    if (root.length <= ROOT_BYTES_MAX) return { root, leaves: Buffer.alloc(0) };
  }
  let leafSize = Math.max(4096, entries.count / 3500);
  for (;;) {
    const directories = buildRootAndLeaves(entries, Math.trunc(leafSize));
    if (directories.root.length <= ROOT_BYTES_MAX) return directories;
    leafSize *= 1.2;
  }
}

function buildRootAndLeaves(entries: EntryList, leafSize: number): Directories {
  const pointers = new EntryList(Math.ceil(entries.count / leafSize));
  const leaves: Buffer[] = [];
  let leavesLength = 0;
  for (let from = 0; from < entries.count; from += leafSize) {
    const leaf = serializeDirectory(entries, from, Math.min(from + leafSize, entries.count));
    pointers.push(entries.tileId(from), 0, leavesLength, leaf.length);
    leaves.push(leaf);
    leavesLength += leaf.length;
  }
  return {
    root: serializeDirectory(pointers, 0, pointers.count),
    leaves: Buffer.concat(leaves, leavesLength),
  };
}

/**
 * One directory, gzipped: the count, then tile ids as deltas, run lengths, lengths and offsets,
 * an offset written 0 where it follows the entry before it and offset + 1 otherwise.
 */
export function serializeDirectory(entries: EntryList, from: number, to: number): Buffer {
  const writer = new VarintWriter((to - from) * 4 * 5 + 10);
  writer.write(to - from);
  let lastId = 0;
  for (let i = from; i < to; i++) {
    writer.write(entries.tileId(i) - lastId);
    lastId = entries.tileId(i);
  }
  for (let i = from; i < to; i++) writer.write(entries.runLength(i));
  for (let i = from; i < to; i++) writer.write(entries.length(i));
  for (let i = from; i < to; i++) {
    const follows = i > from && entries.offset(i) === entries.offset(i - 1) + entries.length(i - 1);
    writer.write(follows ? 0 : entries.offset(i) + 1);
  }
  return gzipSync(writer.bytes());
}

/** Unsigned LEB128 varints of whole numbers up to 2^53, without 32-bit operators. */
class VarintWriter {
  #buffer: Uint8Array;
  #length = 0;

  constructor(capacity: number) {
    this.#buffer = new Uint8Array(capacity);
  }

  write(value: number): void {
    if (this.#length + 10 > this.#buffer.length) {
      const bigger = new Uint8Array(this.#buffer.length * 2 + 10);
      bigger.set(this.#buffer);
      this.#buffer = bigger;
    }
    let rest = value;
    while (rest >= 0x80) {
      this.#buffer[this.#length++] = (rest % 0x80) | 0x80;
      rest = Math.floor(rest / 0x80);
    }
    this.#buffer[this.#length++] = rest;
  }

  bytes(): Uint8Array {
    return this.#buffer.subarray(0, this.#length);
  }
}

/** The header's fields, without the ETag a reader adds; lengths are always written. */
export type HeaderFields = Required<Omit<Header, "etag">>;

/** The fixed 127 bytes: magic, version 3, eleven little-endian uint64s, then the rest. */
export function encodeHeader(header: HeaderFields): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("PMTiles"), 0);
  view.setUint8(7, 3);
  const numbers = [
    header.rootDirectoryOffset,
    header.rootDirectoryLength,
    header.jsonMetadataOffset,
    header.jsonMetadataLength,
    header.leafDirectoryOffset,
    header.leafDirectoryLength,
    header.tileDataOffset,
    header.tileDataLength,
    header.numAddressedTiles,
    header.numTileEntries,
    header.numTileContents,
  ];
  numbers.forEach((value, index) => {
    view.setBigUint64(8 + index * 8, BigInt(value), true);
  });
  view.setUint8(96, header.clustered ? 1 : 0);
  view.setUint8(97, header.internalCompression);
  view.setUint8(98, header.tileCompression);
  view.setUint8(99, header.tileType);
  view.setUint8(100, header.minZoom);
  view.setUint8(101, header.maxZoom);
  view.setInt32(102, e7(header.minLon, Math.floor), true);
  view.setInt32(106, e7(header.minLat, Math.floor), true);
  view.setInt32(110, e7(header.maxLon, Math.ceil), true);
  view.setInt32(114, e7(header.maxLat, Math.ceil), true);
  view.setUint8(118, header.centerZoom);
  view.setInt32(119, e7(header.centerLon, Math.round), true);
  view.setInt32(123, e7(header.centerLat, Math.round), true);
  return bytes;
}

/** Degrees as the header's 1e-7 integers, rounded outward for bounds so they hold the area. */
function e7(degrees: number, round: (value: number) => number): number {
  return round(Number((degrees * 10_000_000).toFixed(3)));
}

/** The metadata JSON, gzipped as the internal compression the written archive declares. */
export function encodeMetadata(metadata: unknown): Buffer {
  return gzipSync(Buffer.from(JSON.stringify(metadata), "utf8"));
}

/** Every archive this writes compresses its directories and metadata with gzip. */
export const INTERNAL_COMPRESSION = Compression.Gzip;
