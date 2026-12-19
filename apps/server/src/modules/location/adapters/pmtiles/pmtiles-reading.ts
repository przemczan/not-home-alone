import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { Compression, readVarint, type DecompressFunc } from "pmtiles";
import { EntryList } from "./pmtiles-writer.ts";

const gunzipAsync = promisify(gunzip);

/**
 * Undoes an archive's internal compression with Node's zlib, for this module and for the
 * `pmtiles` reader, whose own default needs the web streams. Only none and gzip: the builds and
 * every archive this module writes use gzip.
 */
export const decompress: DecompressFunc = async (buffer, compression) => {
  if (compression === Compression.None || compression === Compression.Unknown) return buffer;
  if (compression !== Compression.Gzip) {
    throw new Error(`Compression ${String(compression)} isn't read here: only none and gzip.`);
  }
  const bytes = await gunzipAsync(new Uint8Array(buffer));
  return new Uint8Array(bytes).buffer;
};

/** A directory's entries, from its bytes once decompressed: the inverse of serializeDirectory. */
export function decodeDirectory(bytes: Uint8Array): EntryList {
  const position = { buf: bytes, pos: 0 };
  const count = readVarint(position);
  const tileIds = new Float64Array(count);
  const runLengths = new Uint32Array(count);
  const lengths = new Uint32Array(count);
  let lastId = 0;
  for (let i = 0; i < count; i++) {
    lastId += readVarint(position);
    tileIds[i] = lastId;
  }
  for (let i = 0; i < count; i++) runLengths[i] = readVarint(position);
  for (let i = 0; i < count; i++) lengths[i] = readVarint(position);
  const entries = new EntryList(count);
  let lastEnd = 0;
  for (let i = 0; i < count; i++) {
    const value = readVarint(position);
    const length = lengths[i] ?? 0;
    const offset = value === 0 && i > 0 ? lastEnd : value - 1;
    entries.push(tileIds[i] ?? 0, runLengths[i] ?? 0, offset, length);
    lastEnd = offset + length;
  }
  return entries;
}
