import { open, type FileHandle } from "node:fs/promises";
import { z } from "zod";
import { SECRET_KEY_BYTES } from "../secret-key.ts";
import { STORED_FILE_ID_PATTERN } from "../storage/local-disk-file-storage.ts";
import {
  ARCHIVE_FORMAT,
  ARCHIVE_MANIFEST,
  ARCHIVE_SECRET_KEY,
  SNAPSHOT_DATABASE,
  SNAPSHOT_FILES,
  SNAPSHOT_KINDS,
  type ArchiveManifest,
} from "./layout.ts";
import { TAR_BLOCK } from "./tar-writer.ts";

/**
 * A streaming POSIX ustar reader for the archives {@link TarWriter} writes
 * (docs/installation/updates-and-backups.md#backups). A restore reads an archive that may come
 * from anywhere, so every byte is untrusted: only the exact entries a backup holds are accepted,
 * and anything else (links, devices, extended headers, odd names) is refused, not skipped.
 */

export { STORED_FILE_ID_PATTERN };

const CHUNK_BYTES = 1024 * 1024;
const MAX_MANIFEST_BYTES = 64 * 1024;

const NAME_FIELD = { offset: 0, length: 100 };
const SIZE_FIELD = { offset: 124, length: 12 };
const CHECKSUM_FIELD = { offset: 148, length: 8 };
const TYPE_OFFSET = 156;
const MAGIC_FIELD = { offset: 257, length: 5 };
const PREFIX_FIELD = { offset: 345, length: 155 };

/** The archive can't be restored: unsafe, malformed or not a NotHomeAlone archive. The message says why, naming the entry. */
export class ArchiveRefusedError extends Error {
  override readonly name = "ArchiveRefusedError";
}

export type ArchiveEntry =
  | { readonly kind: "manifest"; readonly manifest: ArchiveManifest }
  | { readonly kind: "database"; readonly size: number; readonly body: AsyncIterable<Uint8Array> }
  | { readonly kind: "secret-key"; readonly key: Buffer }
  | {
      readonly kind: "file";
      readonly id: string;
      readonly size: number;
      readonly body: AsyncIterable<Uint8Array>;
    };

const manifestSchema = z.object({
  format: z.literal(ARCHIVE_FORMAT),
  release: z.string(),
  takenAt: z.string().refine((text) => !Number.isNaN(Date.parse(text))),
  kind: z.enum(SNAPSHOT_KINDS),
});

type EntryName =
  | { readonly kind: "manifest" | "database" | "secret-key" }
  | { readonly kind: "file"; readonly id: string };

interface TarHeader {
  readonly name: string;
  readonly size: number;
  readonly isDirectory: boolean;
}

/**
 * Reads the archive at `path` entry by entry, calling `onEntry` for each and awaiting it. A body
 * the handler doesn't read to its end is skipped, and a body can't be read after its handler
 * returned. Every chunk of a body is a fresh buffer the handler may keep.
 *
 * Throws {@link ArchiveRefusedError} for an archive that is unsafe, malformed, truncated or not a
 * whole NotHomeAlone archive. An error `onEntry` throws, or one of reading the file, propagates
 * unchanged. The file is always closed.
 */
export async function readBackupArchive(
  path: string,
  onEntry: (entry: ArchiveEntry) => Promise<void>,
): Promise<void> {
  const handle = await open(path, "r");
  try {
    const { size } = await handle.stat();
    await new ArchiveReader(handle, path, size).run(onEntry);
  } finally {
    await handle.close();
  }
}

/** The state of one entry's body, shared by the generator the handler reads and the reader. */
interface BodyState {
  remaining: number;
  closed: boolean;
}

class ArchiveReader {
  readonly #handle: FileHandle;
  readonly #path: string;
  readonly #size: number;
  readonly #seen = new Set<string>();
  #position = 0;

  constructor(handle: FileHandle, path: string, size: number) {
    this.#handle = handle;
    this.#path = path;
    this.#size = size;
  }

  async run(onEntry: (entry: ArchiveEntry) => Promise<void>): Promise<void> {
    for (;;) {
      const header = await this.#readHeader();
      if (header === undefined) break;
      await this.#readEntry(header, onEntry);
    }
    const whole = [ARCHIVE_MANIFEST, SNAPSHOT_DATABASE, ARCHIVE_SECRET_KEY].every((name) =>
      this.#seen.has(name),
    );
    if (!whole) throw this.#refused("isn't a whole NotHomeAlone archive");
  }

  #refused(problem: string): ArchiveRefusedError {
    return new ArchiveRefusedError(`The archive ${this.#path} ${problem}`);
  }

  #unsafe(name: string): ArchiveRefusedError {
    return this.#refused(`has an unsafe entry: ${printable(name)}`);
  }

  #truncated(): ArchiveRefusedError {
    return this.#refused("is truncated");
  }

  /** The next entry's header, or undefined at the end-of-archive zero block. */
  async #readHeader(): Promise<TarHeader | undefined> {
    if (this.#position >= this.#size) {
      throw this.#refused("is truncated: it ends without the end-of-archive marker");
    }
    const block = Buffer.alloc(TAR_BLOCK);
    const offset = this.#position;
    await this.#readExact(block);
    if (block.every((byte) => byte === 0)) return undefined;
    if (!checksumMatches(block)) {
      throw this.#refused(`has a damaged header at byte ${String(offset)}`);
    }
    const name = entryName(block);
    const size = parseNumber(block.subarray(SIZE_FIELD.offset, SIZE_FIELD.offset + 12));
    if (size === undefined) throw this.#refused(`has an entry with an unreadable size: ${name}`);
    return this.#typed(block[TYPE_OFFSET], name, size);
  }

  #typed(type: number | undefined, name: string, size: number): TarHeader {
    if (type === 0x30 || type === 0) return { name, size, isDirectory: false };
    if (type === 0x35) {
      if (name !== SNAPSHOT_FILES && name !== `${SNAPSHOT_FILES}/`) throw this.#unsafe(name);
      return { name, size, isDirectory: true };
    }
    throw this.#refused(`has an entry that isn't a plain file: ${printable(name)}`);
  }

  async #readEntry(
    header: TarHeader,
    onEntry: (entry: ArchiveEntry) => Promise<void>,
  ): Promise<void> {
    const { name, size } = header;
    const parsed = header.isDirectory ? undefined : classify(name);
    if (!header.isDirectory && parsed === undefined) throw this.#unsafe(name);
    if (!this.#seen.has(ARCHIVE_MANIFEST) && parsed?.kind !== "manifest") {
      throw this.#refused(`doesn't start with ${ARCHIVE_MANIFEST}: ${printable(name)}`);
    }
    if (parsed !== undefined) {
      if (this.#seen.has(name)) throw this.#refused(`has the entry ${name} twice`);
      this.#seen.add(name);
    }
    const state: BodyState = { remaining: size, closed: false };
    try {
      if (parsed !== undefined) await onEntry(await this.#entry(parsed, name, state));
    } finally {
      state.closed = true;
    }
    await this.#skip(state.remaining + paddingOf(size));
  }

  async #entry(parsed: EntryName, name: string, state: BodyState): Promise<ArchiveEntry> {
    const size = state.remaining;
    if (parsed.kind === "manifest") {
      return { kind: "manifest", manifest: this.#parseManifest(await this.#readAll(state)) };
    }
    if (parsed.kind === "secret-key") {
      if (size !== SECRET_KEY_BYTES) {
        throw this.#refused(`has a key that isn't ${String(SECRET_KEY_BYTES)} bytes: ${name}`);
      }
      return { kind: "secret-key", key: await this.#readAll(state) };
    }
    if (parsed.kind === "file") {
      return { kind: "file", id: parsed.id, size, body: this.#body(state) };
    }
    return { kind: "database", size, body: this.#body(state) };
  }

  async #readAll(state: BodyState): Promise<Buffer> {
    if (state.remaining > MAX_MANIFEST_BYTES) {
      throw this.#refused(`has an entry that is too large to be read: ${String(state.remaining)}`);
    }
    const bytes = Buffer.alloc(state.remaining);
    await this.#readExact(bytes);
    state.remaining = 0;
    return bytes;
  }

  #parseManifest(bytes: Buffer): ArchiveManifest {
    let json: unknown;
    try {
      json = JSON.parse(bytes.toString("utf8"));
    } catch {
      throw this.#refused(`has a ${ARCHIVE_MANIFEST} that isn't valid JSON`);
    }
    const format =
      typeof json === "object" && json !== null ? (json as { format?: unknown }).format : undefined;
    if (format !== ARCHIVE_FORMAT) {
      throw this.#refused(
        `has the format ${JSON.stringify(format)}, which isn't one this release reads`,
      );
    }
    const parsed = manifestSchema.safeParse(json);
    if (!parsed.success)
      throw this.#refused(`has a ${ARCHIVE_MANIFEST} that isn't a valid manifest`);
    return parsed.data;
  }

  async *#body(state: BodyState): AsyncGenerator<Uint8Array> {
    while (state.remaining > 0) {
      if (state.closed)
        throw new Error("An archive entry's body can't be read after its handler returned");
      const chunk = Buffer.allocUnsafe(Math.min(CHUNK_BYTES, state.remaining));
      await this.#readExact(chunk);
      state.remaining -= chunk.byteLength;
      yield chunk;
    }
  }

  async #readExact(buffer: Buffer): Promise<void> {
    let done = 0;
    while (done < buffer.byteLength) {
      const { bytesRead } = await this.#handle.read(
        buffer,
        done,
        buffer.byteLength - done,
        this.#position + done,
      );
      if (bytesRead === 0) throw this.#truncated();
      done += bytesRead;
    }
    this.#position += done;
  }

  /** Moves past bytes nobody reads; they must still be in the file, or it is truncated. */
  async #skip(bytes: number): Promise<void> {
    if (this.#position + bytes > this.#size) throw this.#truncated();
    this.#position += bytes;
  }
}

function paddingOf(size: number): number {
  return (TAR_BLOCK - (size % TAR_BLOCK)) % TAR_BLOCK;
}

function classify(name: string): EntryName | undefined {
  if (name === ARCHIVE_MANIFEST) return { kind: "manifest" };
  if (name === SNAPSHOT_DATABASE) return { kind: "database" };
  if (name === ARCHIVE_SECRET_KEY) return { kind: "secret-key" };
  const prefix = `${SNAPSHOT_FILES}/`;
  if (!name.startsWith(prefix)) return undefined;
  const id = name.slice(prefix.length);
  return STORED_FILE_ID_PATTERN.test(id) ? { kind: "file", id } : undefined;
}

/** The entry's name: `prefix/name` when the header is ustar and has a prefix. */
function entryName(block: Buffer): string {
  const name = cString(block, NAME_FIELD);
  const magic = block.toString(
    "latin1",
    MAGIC_FIELD.offset,
    MAGIC_FIELD.offset + MAGIC_FIELD.length,
  );
  const prefix = magic === "ustar" ? cString(block, PREFIX_FIELD) : "";
  return prefix === "" ? name : `${prefix}/${name}`;
}

function cString(block: Buffer, field: { offset: number; length: number }): string {
  const end = block.indexOf(0, field.offset);
  const stop = end === -1 || end > field.offset + field.length ? field.offset + field.length : end;
  return block.toString("utf8", field.offset, stop);
}

/** The sum of the header's bytes with the checksum field as spaces; GNU tar accepts a signed sum too. */
function checksumMatches(block: Buffer): boolean {
  const stored = parseNumber(
    block.subarray(CHECKSUM_FIELD.offset, CHECKSUM_FIELD.offset + CHECKSUM_FIELD.length),
  );
  if (stored === undefined) return false;
  let unsigned = 0;
  let signed = 0;
  for (let index = 0; index < TAR_BLOCK; index += 1) {
    const inField =
      index >= CHECKSUM_FIELD.offset && index < CHECKSUM_FIELD.offset + CHECKSUM_FIELD.length;
    const byte = inField ? 0x20 : (block[index] ?? 0);
    unsigned += byte;
    signed += byte > 127 ? byte - 256 : byte;
  }
  return stored === unsigned || stored === signed;
}

/** An octal field (NUL or space terminated) or a GNU base-256 one; undefined when it is neither or isn't a safe integer. */
function parseNumber(field: Uint8Array): number | undefined {
  const first = field[0];
  if (first === undefined) return undefined;
  if (first === 0x80) {
    let value = 0n;
    for (const byte of field.subarray(1)) value = (value << 8n) | BigInt(byte);
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : undefined;
  }
  if (first > 0x7f) return undefined;
  const end = field.indexOf(0);
  const text = Buffer.from(end === -1 ? field : field.subarray(0, end))
    .toString("latin1")
    .trim();
  if (!/^[0-7]+$/.test(text)) return undefined;
  const value = Number.parseInt(text, 8);
  return Number.isSafeInteger(value) ? value : undefined;
}

/** A name for a message: control and unprintable characters would garble an admin's terminal. */
function printable(name: string): string {
  return name.replaceAll(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, "?");
}
