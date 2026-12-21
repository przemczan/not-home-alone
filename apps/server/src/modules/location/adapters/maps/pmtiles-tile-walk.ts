import { bytesToHeader, Compression, tileIdToZxy, zxyToTileId, type Header } from "pmtiles";
import { NodeFileSource } from "../pmtiles/node-file-source.ts";
import { decodeDirectory, decompress } from "../pmtiles/pmtiles-reading.ts";
import type { EntryList } from "../pmtiles/pmtiles-writer.ts";

/** The header and the root directory are within the first 16 KiB of a PMTiles v3 archive. */
const FIRST_BYTES = 16_384;
/** The spec nests leaves at most this deep below the root; deeper is a broken file. */
const DEPTH_MAX = 4;

/** One tile of a map file, as stored, with where it is. */
export interface WalkedTile {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly bytes: Uint8Array;
  readonly compression: "none" | "gzip";
}

/**
 * Every tile of a PMTiles v3 file at its highest zoom, in tile id order, read one at a time, a run
 * of the same tile once: only
 * the directories on the way to the tile are held, so memory stays small whatever the file's size.
 * The file is read through its own handle, so a map file replaced meanwhile is still read whole.
 */
export async function* tilesAtHighestZoom(path: string): AsyncGenerator<WalkedTile> {
  const source = await NodeFileSource.open(path);
  try {
    const { data } = await source.getBytes(0, FIRST_BYTES);
    const header = bytesToHeader(data);
    if (header.specVersion !== 3) throw new Error(`${path} isn't PMTiles version 3.`);
    const compression = tileCompression(header);
    const z = header.maxZoom;
    const first = zxyToTileId(z, 0, 0);
    const end = zxyToTileId(z + 1, 0, 0);
    const read = async (offset: number, length: number): Promise<Uint8Array> =>
      new Uint8Array((await source.getBytes(offset, length)).data);
    const directory = async (offset: number, length: number): Promise<EntryList> =>
      decodeDirectory(
        new Uint8Array(
          await decompress(
            (await source.getBytes(offset, length)).data,
            header.internalCompression,
          ),
        ),
      );

    async function* walk(entries: EntryList, depth: number): AsyncGenerator<WalkedTile> {
      if (depth > DEPTH_MAX) throw new Error(`${path} nests its leaves too deep.`);
      for (let index = 0; index < entries.count; index++) {
        const from = entries.tileId(index);
        const next = index + 1 < entries.count ? entries.tileId(index + 1) : Number.MAX_VALUE;
        // A leaf covers the ids up to the next entry's; a run its own length.
        const runLength = entries.runLength(index);
        const to = runLength === 0 ? next : from + runLength;
        if (to <= first || from >= end) continue;
        if (runLength === 0) {
          const leaf = await directory(
            header.leafDirectoryOffset + entries.offset(index),
            entries.length(index),
          );
          yield* walk(leaf, depth + 1);
          continue;
        }
        // A run repeats one tile, such as open sea or forest: no name is in it but once.
        const [, x, y] = tileIdToZxy(Math.max(from, first));
        const bytes = await read(
          header.tileDataOffset + entries.offset(index),
          entries.length(index),
        );
        yield { z, x, y, bytes, compression };
      }
    }

    yield* walk(await directory(header.rootDirectoryOffset, header.rootDirectoryLength), 0);
  } finally {
    await source.close();
  }
}

function tileCompression(header: Header): WalkedTile["compression"] {
  if (header.tileCompression === Compression.Gzip) return "gzip";
  if (header.tileCompression === Compression.None) return "none";
  throw new Error(`Tiles compressed as ${String(header.tileCompression)} aren't read.`);
}
