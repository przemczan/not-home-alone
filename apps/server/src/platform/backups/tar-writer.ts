import { open } from "node:fs/promises";
import { PRIVATE_FILE_MODE } from "./layout.ts";

/**
 * A minimal POSIX ustar writer for backup archives (docs/installation/updates-and-backups.md#backups).
 * An archive is a plain `.tar` any system's `tar` reads, so a restore needs nothing of ours; it is
 * written here rather than with a dependency because it only ever holds a few regular files.
 */

export const TAR_BLOCK = 512;
const NAME_BYTES = 100;
const CHUNK_BYTES = 1024 * 1024;
/** The largest size the 12-byte octal field holds; larger ones are written in base-256 (GNU). */
export const MAX_OCTAL_SIZE = 8 * 1024 * 1024 * 1024 - 1;
const ZERO_BLOCK = new Uint8Array(TAR_BLOCK);

/** Where the archive's bytes go; the target's file, or a test's fake one. */
export interface TarSink {
  /** Writes all of `bytes`. */
  write(bytes: Uint8Array): Promise<void>;
  sync(): Promise<void>;
  close(): Promise<void>;
}

export interface TarHeaderFields {
  readonly name: string;
  readonly size: number;
  readonly mode: number;
  readonly uid: number;
  readonly gid: number;
  readonly mtime: Date;
}

export interface TarWriterOptions {
  /** The owner every entry is written with: the service user's, so a restore keeps it. */
  readonly uid: number;
  readonly gid: number;
  /** Every entry's modification time: the snapshot's. */
  readonly mtime: Date;
}

/** Thrown for an entry name the ustar `name` field can't hold. */
export class TarNameError extends Error {
  override readonly name = "TarNameError";
}

/** Entries are written in the order they are added; {@link finish} ends the archive. */
export class TarWriter {
  readonly #sink: TarSink;
  readonly #options: TarWriterOptions;
  #bytes = 0;

  constructor(sink: TarSink, options: TarWriterOptions) {
    this.#sink = sink;
    this.#options = options;
  }

  /** The bytes written so far: the archive's size once finished. */
  get bytesWritten(): number {
    return this.#bytes;
  }

  async addBytes(name: string, bytes: Uint8Array): Promise<void> {
    await this.#write(this.#header(name, bytes.byteLength));
    await this.#write(bytes);
    await this.#pad(bytes.byteLength);
  }

  /**
   * Streams the file at `path`. Its size is read when it is opened and written in the header
   * first, so a file that grows or shrinks meanwhile would break the archive: that fails instead.
   */
  async addFile(name: string, path: string): Promise<void> {
    const source = await open(path, "r");
    try {
      const { size } = await source.stat();
      await this.#write(this.#header(name, size));
      const buffer = new Uint8Array(Math.min(CHUNK_BYTES, Math.max(size, 1)));
      let done = 0;
      while (done < size) {
        const { bytesRead } = await source.read(
          buffer,
          0,
          Math.min(buffer.byteLength, size - done),
        );
        if (bytesRead === 0) throw new Error(`${path} shrank while it was archived`);
        await this.#write(buffer.subarray(0, bytesRead));
        done += bytesRead;
      }
      const { bytesRead: beyond } = await source.read(buffer, 0, 1);
      if (beyond !== 0) throw new Error(`${path} grew while it was archived`);
      await this.#pad(size);
    } finally {
      await source.close();
    }
  }

  /** Writes the two zero blocks that end an archive, then syncs and closes the sink. */
  async finish(): Promise<void> {
    await this.#write(ZERO_BLOCK);
    await this.#write(ZERO_BLOCK);
    await this.#sink.sync();
    await this.#sink.close();
  }

  /** Closes the sink after a failure, ignoring a further error: the caller removes the file. */
  async abort(): Promise<void> {
    await this.#sink.close().catch(() => undefined);
  }

  #header(name: string, size: number): Uint8Array {
    const { uid, gid, mtime } = this.#options;
    return tarHeader({ name, size, mode: PRIVATE_FILE_MODE, uid, gid, mtime });
  }

  async #pad(size: number): Promise<void> {
    const rest = size % TAR_BLOCK;
    if (rest !== 0) await this.#write(ZERO_BLOCK.subarray(rest));
  }

  async #write(bytes: Uint8Array): Promise<void> {
    if (bytes.byteLength === 0) return;
    await this.#sink.write(bytes);
    this.#bytes += bytes.byteLength;
  }
}

/** A ustar header block for a regular file. */
export function tarHeader(fields: TarHeaderFields): Uint8Array {
  const header = new Uint8Array(TAR_BLOCK);
  const name = new TextEncoder().encode(fields.name);
  if (name.byteLength === 0 || name.byteLength > NAME_BYTES) {
    throw new TarNameError(`A tar entry name must be 1 to ${NAME_BYTES} bytes: ${fields.name}`);
  }
  header.set(name, 0);
  writeNumber(header, 100, 8, fields.mode);
  writeNumber(header, 108, 8, fields.uid);
  writeNumber(header, 116, 8, fields.gid);
  writeNumber(header, 124, 12, fields.size);
  writeNumber(header, 136, 12, Math.floor(fields.mtime.getTime() / 1000));
  header.fill(0x20, 148, 156); // The checksum is summed with its own field as spaces.
  header[156] = 0x30; // "0": a regular file.
  header.set(ascii("ustar\0"), 257);
  header.set(ascii("00"), 263);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.set(ascii(`${checksum.toString(8).padStart(6, "0")}\0 `), 148);
  return header;
}

/**
 * A numeric field: octal digits and a NUL when they fit, else GNU base-256, the high bit of the
 * first byte set and the value big-endian in the rest, which GNU tar, bsdtar and busybox read.
 */
function writeNumber(header: Uint8Array, offset: number, length: number, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`A tar header number must be a whole number of 0 or more: ${value}`);
  }
  const octal = value.toString(8);
  if (octal.length < length) {
    header.set(ascii(`${octal.padStart(length - 1, "0")}\0`), offset);
    return;
  }
  let rest = BigInt(value);
  for (let index = offset + length - 1; index > offset; index -= 1) {
    header[index] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  header[offset] = 0x80;
}

function ascii(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/**
 * Creates the file at `path` for an archive: never over an existing one (`wx`), and mode 0600 set
 * again after it is made, as the umask may have taken bits off (decision 0008: an archive holds
 * the secret key).
 */
export async function openTarFile(path: string): Promise<TarSink> {
  const file = await open(path, "wx", PRIVATE_FILE_MODE);
  try {
    await file.chmod(PRIVATE_FILE_MODE);
  } catch (error) {
    await file.close();
    throw error;
  }
  return {
    write: async (bytes) => {
      let done = 0;
      while (done < bytes.byteLength) {
        const { bytesWritten } = await file.write(bytes, done, bytes.byteLength - done);
        done += bytesWritten;
      }
    },
    sync: () => file.sync(),
    close: () => file.close(),
  };
}
