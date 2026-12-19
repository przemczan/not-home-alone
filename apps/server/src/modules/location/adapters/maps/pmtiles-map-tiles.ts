import { bytesToHeader, Compression, zxyToTileId, type Header } from "pmtiles";
import { NoMapFile } from "../../domain/errors.ts";
import type { MapFileZooms, MapTiles, StoredTile } from "../../ports/map-file.ts";
import { NodeFileSource } from "../pmtiles/node-file-source.ts";
import type { EntryList } from "../pmtiles/pmtiles-writer.ts";
import { decodeDirectory, decompress } from "../pmtiles/pmtiles-reading.ts";
import type { MapFileStore } from "./map-file-store.ts";

/**
 * `map.json` is read again at most once a second: a tile request costs no file read of it, and a
 * new map file is served within a second of its install ({@link PmtilesMapTiles.reload} at once).
 */
const RECHECK_MS = 1_000;
/** The header and the root directory are within the first 16 KiB of a PMTiles v3 archive. */
const FIRST_BYTES = 16_384;
/** A full-detail country has a few thousand leaves; the ones near the members are read over and over. */
const LEAVES_KEPT = 64;
/** The spec nests leaves at most this deep below the root; deeper is a broken file. */
const DEPTH_MAX = 4;

/**
 * Reads the family's map file (docs/location/maps.md#the-map-file) for the tile route and the
 * place names. Tiles come back as stored, gzipped as the header says, since every MapLibre client
 * takes `Content-Encoding: gzip`: so they are looked up here, through the root directory kept in
 * memory and the leaves read lately, rather than with `pmtiles`' reader, which decompresses them.
 * When `map.json` names another file, that one is opened and the old one closed once the reads
 * already on it end.
 */
export class PmtilesMapTiles implements MapTiles, MapFileZooms {
  readonly #store: Pick<MapFileStore, "current" | "pathOf">;
  readonly #now: () => number;
  #checked: Promise<OpenMapFile | undefined> | undefined;
  #checkedAt = 0;

  constructor(
    store: Pick<MapFileStore, "current" | "pathOf">,
    options: { readonly now?: () => number } = {},
  ) {
    this.#store = store;
    this.#now = options.now ?? Date.now;
  }

  /** Reads `map.json` again on the next read, as after installing a new map file. */
  reload(): void {
    this.#checkedAt = Number.NEGATIVE_INFINITY;
  }

  async maxZoom(): Promise<number | undefined> {
    return (await this.zooms())?.maxZoom;
  }

  async zooms(): Promise<{ readonly minZoom: number; readonly maxZoom: number } | undefined> {
    const file = await this.#file();
    return file === undefined
      ? undefined
      : { minZoom: file.header.minZoom, maxZoom: file.header.maxZoom };
  }

  async tile(z: number, x: number, y: number): Promise<StoredTile | undefined> {
    for (;;) {
      const file = await this.#file();
      if (file === undefined) throw new NoMapFile();
      // Swapped out between the check and now: the next check gives the new file.
      if (!file.acquire()) continue;
      try {
        return await file.tile(z, x, y);
      } finally {
        file.release();
      }
    }
  }

  /** Closes the file open now, for the server's stop. */
  async close(): Promise<void> {
    const file = await this.#checked?.catch(() => undefined);
    this.#checked = undefined;
    file?.retire();
  }

  #file(): Promise<OpenMapFile | undefined> {
    const now = this.#now();
    if (this.#checked !== undefined && now - this.#checkedAt < RECHECK_MS) return this.#checked;
    this.#checkedAt = now;
    this.#checked = this.#opened(this.#checked);
    return this.#checked;
  }

  /** The file `map.json` names now: the one open before when it is the same, else opened anew. */
  async #opened(
    before: Promise<OpenMapFile | undefined> | undefined,
  ): Promise<OpenMapFile | undefined> {
    const previous = await before?.catch(() => undefined);
    const record = this.#store.current();
    if (previous !== undefined && record?.fileName === previous.fileName) return previous;
    previous?.retire();
    if (record === undefined) return undefined;
    return OpenMapFile.open(this.#store.pathOf(record.fileName), record.fileName);
  }
}

/** One map file, open for reading, with its header and directories. */
class OpenMapFile {
  readonly fileName: string;
  readonly header: Header;
  readonly #source: NodeFileSource;
  readonly #root: EntryList;
  /** Leaf directories by their offset, the most recently used last. */
  readonly #leaves = new Map<number, Promise<EntryList>>();
  #reading = 0;
  #retired = false;

  private constructor(fileName: string, source: NodeFileSource, header: Header, root: EntryList) {
    this.fileName = fileName;
    this.#source = source;
    this.header = header;
    this.#root = root;
  }

  /** Throws NoMapFile when the file is gone, and an Error when it isn't a PMTiles v3 archive. */
  static async open(path: string, fileName: string): Promise<OpenMapFile> {
    let source: NodeFileSource;
    try {
      source = await NodeFileSource.open(path);
    } catch (error) {
      if (isNotFound(error)) throw new NoMapFile();
      throw error;
    }
    try {
      const { data } = await source.getBytes(0, FIRST_BYTES);
      const magic = new TextDecoder().decode(new Uint8Array(data, 0, Math.min(7, data.byteLength)));
      if (magic !== "PMTiles") throw new Error(`The map file ${fileName} isn't a PMTiles archive.`);
      const header = bytesToHeader(data);
      if (header.specVersion !== 3) {
        throw new Error(`The map file ${fileName} isn't PMTiles version 3.`);
      }
      const root = await readDirectory(
        source,
        header,
        header.rootDirectoryOffset,
        header.rootDirectoryLength,
      );
      return new OpenMapFile(fileName, source, header, root);
    } catch (error) {
      await source.close();
      throw error;
    }
  }

  /** False once retired: the caller asks for the file in use instead. */
  acquire(): boolean {
    if (this.#retired) return false;
    this.#reading += 1;
    return true;
  }

  release(): void {
    this.#reading -= 1;
    this.#closeWhenIdle();
  }

  /** No new reads; the file closes once the reads on it end. */
  retire(): void {
    this.#retired = true;
    this.#closeWhenIdle();
  }

  async tile(z: number, x: number, y: number): Promise<StoredTile | undefined> {
    if (z < this.header.minZoom || z > this.header.maxZoom) return undefined;
    if (x >= 2 ** z || y >= 2 ** z) return undefined;
    const found = await this.#find(zxyToTileId(z, x, y));
    if (found === undefined) return undefined;
    const { data } = await this.#source.getBytes(
      this.header.tileDataOffset + found.offset,
      found.length,
    );
    if (data.byteLength !== found.length) {
      throw new Error(`The map file ${this.fileName} ends inside a tile.`);
    }
    return { bytes: new Uint8Array(data), compression: tileCompression(this.header) };
  }

  /** The tile's place in the tile data, through the root and as many leaves as it takes. */
  async #find(
    tileId: number,
  ): Promise<{ readonly offset: number; readonly length: number } | undefined> {
    let directory = this.#root;
    for (let depth = 0; depth <= DEPTH_MAX; depth++) {
      const index = entryFor(directory, tileId);
      if (index === undefined) return undefined;
      const offset = directory.offset(index);
      const length = directory.length(index);
      if (directory.runLength(index) > 0) return { offset, length };
      directory = await this.#leaf(offset, length);
    }
    throw new Error(`The map file ${this.fileName} nests its leaves too deep.`);
  }

  #leaf(offset: number, length: number): Promise<EntryList> {
    const kept = this.#leaves.get(offset);
    if (kept !== undefined) {
      this.#leaves.delete(offset);
      this.#leaves.set(offset, kept);
      return kept;
    }
    const reading = readDirectory(
      this.#source,
      this.header,
      this.header.leafDirectoryOffset + offset,
      length,
    );
    this.#leaves.set(offset, reading);
    reading.catch(() => this.#leaves.delete(offset));
    for (const oldest of this.#leaves.keys()) {
      if (this.#leaves.size <= LEAVES_KEPT) break;
      this.#leaves.delete(oldest);
    }
    return reading;
  }

  #closeWhenIdle(): void {
    if (this.#retired && this.#reading === 0) void this.#source.close().catch(() => undefined);
  }
}

async function readDirectory(
  source: NodeFileSource,
  header: Header,
  offset: number,
  length: number,
): Promise<EntryList> {
  const { data } = await source.getBytes(offset, length);
  return decodeDirectory(new Uint8Array(await decompress(data, header.internalCompression)));
}

/**
 * The entry holding the tile, as `pmtiles`' findTile finds it: the last entry at or before the
 * tile id, when it is a leaf pointer (run length 0) or its run reaches the tile.
 */
function entryFor(directory: EntryList, tileId: number): number | undefined {
  let low = 0;
  let high = directory.count - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const at = directory.tileId(middle);
    if (at === tileId) return middle;
    if (at < tileId) low = middle + 1;
    else high = middle - 1;
  }
  if (high < 0) return undefined;
  const runLength = directory.runLength(high);
  if (runLength === 0) return high;
  return tileId - directory.tileId(high) < runLength ? high : undefined;
}

/** Protomaps builds, and so every map file cut from them, gzip their tiles. */
function tileCompression(header: Header): StoredTile["compression"] {
  if (header.tileCompression === Compression.Gzip) return "gzip";
  if (header.tileCompression === Compression.None) return "none";
  throw new Error(`Tiles compressed as ${String(header.tileCompression)} aren't served.`);
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
