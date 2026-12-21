// Unpacks a release tarball as root without trusting it: the tarball is signed, but verify unpacks
// it before anything else may read it, so the unpacker alone keeps it inside its folder
// (docs/installation/updates-and-backups.md#the-helper-service).
//
// It reads the POSIX formats scripts/release/build-tarball.ts packs with (`--format=pax`): ustar
// headers, each with the `ustar\0` magic, and pax `x` headers for long paths. GNU tar's own format,
// with its `L` and `K` long-name headers, is never written by that build, so it is refused like any
// other unknown header.
import { constants, createReadStream } from "node:fs";
import {
  chmod,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  symlink,
  type FileHandle,
} from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { createGunzip } from "node:zlib";
import { ReleaseRefusal } from "./refusal.ts";

export interface UnpackOptions {
  readonly tarball: string;
  /** Must be empty or not exist yet. On a refusal it is left part-written for the caller to remove. */
  readonly destination: string;
  /** The tarball's one top folder, such as `nothomealone-1.2.3-linux-x64`. */
  readonly topFolder: string;
  /**
   * The most the tarball may unpack to, 1 GiB when left out: the files together, and the whole
   * gunzipped stream, headers and padding included, counted as it streams.
   */
  readonly maxUnpackedBytes?: number;
}

const BLOCK = 512;
const DEFAULT_MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;
/** A pax header holds a path or two; anything bigger is not one this build wrote. */
const MAX_PAX_HEADER_BYTES = 64 * 1024;
/** GNU tar pads the archive to a 10 KiB record after its end; more than this is not padding. */
const MAX_TRAILING_BYTES = 64 * 1024;
const WRITE_CHUNK = 1024 * 1024;
const SPECIAL_MODE_BITS = 0o7000;
const ANY_EXECUTE_BIT = 0o111;

function refuse(message: string): never {
  throw new ReleaseRefusal("unsafe-archive", message);
}

function refuseTooLarge(maxBytes: number): never {
  refuse(`The tarball unpacks to more than ${maxBytes} bytes`);
}

/**
 * A gzip stream read in exact amounts, refusing an archive that ends early. Every byte it gives,
 * headers and padding too, counts against the cap as it streams, so a gzip bomb of empty entries
 * is refused as surely as one big file.
 */
class ArchiveReader {
  readonly #chunks: AsyncIterator<Buffer>;
  readonly #maxBytes: number;
  #buffered: Buffer = Buffer.alloc(0);
  #taken = 0;

  constructor(chunks: AsyncIterable<Buffer>, maxBytes: number) {
    this.#chunks = chunks[Symbol.asyncIterator]();
    this.#maxBytes = maxBytes;
  }

  async #next(): Promise<Buffer | null> {
    try {
      const { done, value } = await this.#chunks.next();
      return done === true ? null : value;
    } catch (error) {
      // zlib names its errors Z_…, such as Z_BUF_ERROR for a gzip stream cut short.
      if (error instanceof Error && "code" in error && String(error.code).startsWith("Z_")) {
        refuse(`The tarball is not a whole gzip stream: ${error.message}`);
      }
      throw error;
    }
  }

  /** One to `max` bytes, as many as are at hand. */
  async some(max: number): Promise<Buffer> {
    while (this.#buffered.length === 0) {
      const chunk = await this.#next();
      if (chunk === null) refuse("The tarball ends in the middle of an entry");
      this.#buffered = chunk;
    }
    const taken = this.#buffered.subarray(0, max);
    this.#buffered = this.#buffered.subarray(taken.length);
    this.#taken += taken.length;
    if (this.#taken > this.#maxBytes) refuseTooLarge(this.#maxBytes);
    return taken;
  }

  async exactly(length: number): Promise<Buffer> {
    const parts: Buffer[] = [];
    let remaining = length;
    while (remaining > 0) {
      const part = await this.some(remaining);
      parts.push(part);
      remaining -= part.length;
    }
    return Buffer.concat(parts);
  }

  async skip(length: number): Promise<void> {
    let remaining = length;
    while (remaining > 0) remaining -= (await this.some(remaining)).length;
  }

  /**
   * Reads to the end of the gzip stream, so a damaged one is refused, and refuses anything after
   * the archive's end but a record's zero padding.
   */
  async drain(): Promise<void> {
    let count = 0;
    let chunk: Buffer | null = this.#buffered;
    this.#buffered = Buffer.alloc(0);
    while (chunk !== null) {
      count += chunk.length;
      if (count > MAX_TRAILING_BYTES || chunk.some((byte) => byte !== 0)) {
        refuse("The tarball goes on after its end");
      }
      chunk = await this.#next();
    }
  }
}

function text(field: Buffer): string {
  const end = field.indexOf(0);
  return field.subarray(0, end === -1 ? field.length : end).toString("utf8");
}

/** An octal number field: digits, padded with spaces or NULs; GNU's base-256 form is refused. */
function octal(field: Buffer, name: string): number {
  const digits = field.toString("latin1").replace(/^[ \0]+|[ \0]+$/g, "");
  if (!/^[0-7]{1,12}$/.test(digits)) refuse(`A header's ${name} is not an octal number`);
  return Number.parseInt(digits, 8);
}

interface Header {
  readonly name: string;
  readonly mode: number;
  readonly size: number;
  readonly type: string;
  readonly linkName: string;
}

function parseHeader(block: Buffer): Header {
  const stored = octal(block.subarray(148, 156), "checksum");
  let sum = 0;
  for (let index = 0; index < BLOCK; index += 1) {
    sum += index >= 148 && index < 156 ? 0x20 : (block[index] ?? 0);
  }
  if (sum !== stored) refuse("A header's checksum doesn't match");
  if (block.toString("latin1", 257, 265) !== "ustar\u000000") {
    refuse("A header is not a POSIX ustar header");
  }
  const name = text(block.subarray(0, 100));
  const prefix = text(block.subarray(345, 500));
  return {
    name: prefix === "" ? name : `${prefix}/${name}`,
    mode: octal(block.subarray(100, 108), "mode"),
    size: octal(block.subarray(124, 136), "size"),
    type: String.fromCharCode(block[156] ?? 0),
    linkName: text(block.subarray(157, 257)),
  };
}

interface PaxOverrides {
  path?: string;
  linkpath?: string;
  size?: number;
}

/** Records of `<length> <key>=<value>\n`, the length counting the whole record. */
function parsePax(data: Buffer): PaxOverrides {
  const overrides: PaxOverrides = {};
  let offset = 0;
  while (offset < data.length) {
    const space = data.indexOf(0x20, offset);
    const length = Number(data.toString("latin1", offset, space));
    const record = data.subarray(offset, offset + length);
    if (
      space === -1 ||
      !/^[1-9]\d*$/.test(data.toString("latin1", offset, space)) ||
      record.length !== length ||
      record[length - 1] !== 0x0a
    ) {
      refuse("A pax header's record is out of form");
    }
    const field = record.subarray(space - offset + 1, length - 1).toString("utf8");
    const equals = field.indexOf("=");
    if (equals < 1) refuse("A pax header's record is out of form");
    const key = field.slice(0, equals);
    const value = field.slice(equals + 1);
    if (key === "path") overrides.path = value;
    else if (key === "linkpath") overrides.linkpath = value;
    else if (key === "size") {
      if (!/^\d{1,15}$/.test(value)) refuse("A pax header's size is not a number");
      overrides.size = Number(value);
    } else if (key.startsWith("GNU.sparse")) {
      // A sparse file's data is laid out differently; the release build writes none.
      refuse("A pax header describes a sparse file");
    }
    // The other keys, such as mtime, uid or uname, change nothing the unpacker writes.
    offset += length;
  }
  return overrides;
}

/**
 * The entry's path, checked: relative, under the top folder, with no empty, `.` or `..` component.
 * A folder's trailing slashes are dropped.
 */
function entryPath(name: string, topFolder: string): string {
  const trimmed = name.replace(/\/+$/, "");
  if (name.includes("\0")) refuse("An entry's name holds a NUL byte");
  if (name.startsWith("/")) refuse(`${name} is an absolute path`);
  const components = trimmed.split("/");
  if (components.some((component) => component === "" || component === "." || component === "..")) {
    refuse(`${name} has an empty, . or .. component`);
  }
  if (components[0] !== topFolder) refuse(`${name} is not under ${topFolder}/`);
  return components.join("/");
}

/**
 * A symlink may only point inside the top folder. Its `..` components must all come first: they
 * climb real folders, as no entry is unpacked through a link, while a `..` after a link could climb
 * out of wherever that link leads.
 */
function checkSymlinkTarget(path: string, target: string, topFolder: string): void {
  if (target === "" || target.includes("\0")) refuse(`The link ${path} has no target`);
  if (target.startsWith("/")) refuse(`The link ${path} points at the absolute path ${target}`);
  const components = target.split("/").filter((part) => part !== "" && part !== ".");
  const climbs = components.findIndex((component) => component !== "..");
  const leading = climbs === -1 ? components.length : climbs;
  if (components.slice(leading).includes("..")) {
    refuse(`The link ${path} has a .. after another component in ${target}`);
  }
  const folder = path.split("/").slice(0, -1);
  if (leading >= folder.length) refuse(`The link ${path} points outside ${topFolder}/`);
}

type Kind = "directory" | "implicit-directory" | "file" | "symlink";

/** Unpacks entries into an empty folder, knowing everything it has created there. */
class Unpacker {
  readonly #destination: string;
  readonly #topFolder: string;
  readonly #maxBytes: number;
  readonly #created = new Map<string, Kind>();
  #unpackedBytes = 0;

  constructor(options: UnpackOptions) {
    this.#destination = options.destination;
    this.#topFolder = options.topFolder;
    this.#maxBytes = options.maxUnpackedBytes ?? DEFAULT_MAX_UNPACKED_BYTES;
  }

  #on(path: string): string {
    return join(this.#destination, path);
  }

  /** The entry's folders, made as needed; never through a file or a link the archive made. */
  async #parents(path: string): Promise<void> {
    const components = path.split("/");
    for (let count = 1; count < components.length; count += 1) {
      const folder = components.slice(0, count).join("/");
      const kind = this.#created.get(folder);
      if (kind === "file" || kind === "symlink")
        refuse(`${path} goes through the ${kind} ${folder}`);
      if (kind === undefined) {
        await mkdir(this.#on(folder), { mode: 0o755 });
        await chmod(this.#on(folder), 0o755);
        this.#created.set(folder, "implicit-directory");
      }
    }
  }

  #claim(path: string, kind: Kind): void {
    const existing = this.#created.get(path);
    if (existing !== undefined && !(existing === "implicit-directory" && kind === "directory")) {
      refuse(`${path} is in the tarball twice`);
    }
    this.#created.set(path, kind);
  }

  async directory(path: string): Promise<void> {
    const existing = this.#created.get(path);
    this.#claim(path, "directory");
    if (existing === "implicit-directory") return;
    await this.#parents(path);
    await mkdir(this.#on(path), { mode: 0o755 });
    await chmod(this.#on(path), 0o755);
  }

  async file(path: string, header: Header, size: number, reader: ArchiveReader): Promise<void> {
    if (path === this.#topFolder) refuse(`${path} must be a folder`);
    // Checked before reading, so a big file is refused before it is written.
    this.#unpackedBytes += size;
    if (this.#unpackedBytes > this.#maxBytes) refuseTooLarge(this.#maxBytes);
    this.#claim(path, "file");
    await this.#parents(path);
    const mode = (header.mode & ANY_EXECUTE_BIT) === 0 ? 0o644 : 0o755;
    const handle = await open(
      this.#on(path),
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      mode,
    );
    try {
      await handle.chmod(mode);
      await copyContents(reader, handle, size);
    } finally {
      await handle.close();
    }
  }

  async symlink(path: string, target: string): Promise<void> {
    if (path === this.#topFolder) refuse(`${path} must be a folder`);
    checkSymlinkTarget(path, target, this.#topFolder);
    this.#claim(path, "symlink");
    await this.#parents(path);
    await symlink(target, this.#on(path));
  }

  async hardLink(path: string, target: string): Promise<void> {
    if (path === this.#topFolder) refuse(`${path} must be a folder`);
    if (this.#created.get(target) !== "file") {
      refuse(`The hard link ${path} points at ${target}, not a file unpacked before it`);
    }
    this.#claim(path, "file");
    await this.#parents(path);
    await link(this.#on(target), this.#on(path));
  }
}

async function copyContents(
  reader: ArchiveReader,
  handle: FileHandle,
  size: number,
): Promise<void> {
  let remaining = size;
  while (remaining > 0) {
    let chunk = await reader.some(Math.min(remaining, WRITE_CHUNK));
    remaining -= chunk.length;
    while (chunk.length > 0) {
      const { bytesWritten } = await handle.write(chunk);
      chunk = chunk.subarray(bytesWritten);
    }
  }
}

function padding(size: number): number {
  return (BLOCK - (size % BLOCK)) % BLOCK;
}

const REFUSED_TYPES = new Map([
  ["3", "a character device"],
  ["4", "a block device"],
  ["6", "a FIFO"],
  ["g", "a pax global header"],
]);

/** Files (`0`, or `\0` in old tarballs), hard links, symlinks and folders. */
const KNOWN_TYPES = new Set(["0", "\0", "1", "2", "5"]);

async function prepareDestination(destination: string): Promise<void> {
  try {
    await mkdir(destination, { mode: 0o755 });
    return;
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  }
  const status = await lstat(destination);
  if (!status.isDirectory() || (await readdir(destination)).length > 0) {
    throw new Error(`${destination} must be an empty folder to unpack into`);
  }
}

interface Entry {
  readonly path: string;
  readonly header: Header;
  /** The contents' size; only a file has any. */
  readonly size: number;
  readonly linkName: string;
}

/**
 * Walks the archive's entries, checking each header as any reader of a release must. A file's
 * visitor reads exactly `entry.size` bytes of its contents from the reader; the walk then skips
 * its padding.
 */
async function walkEntries(
  reader: ArchiveReader,
  topFolder: string,
  visit: (entry: Entry) => Promise<void>,
): Promise<void> {
  let pax: PaxOverrides | null = null;
  for (;;) {
    const block = await reader.exactly(BLOCK);
    if (block.every((byte) => byte === 0)) {
      if (pax !== null) refuse("The tarball ends after a pax header");
      if (!(await reader.exactly(BLOCK)).every((byte) => byte === 0)) {
        refuse("The tarball has a lone zero block before its end");
      }
      return;
    }
    const header = parseHeader(block);
    if (header.type === "x") {
      if (pax !== null) refuse("The tarball has two pax headers in a row");
      if (header.size > MAX_PAX_HEADER_BYTES) refuse("A pax header is too large");
      pax = parsePax(await reader.exactly(header.size));
      await reader.skip(padding(header.size));
      continue;
    }
    const path = entryPath(pax?.path ?? header.name, topFolder);
    const size = pax?.size ?? header.size;
    const linkName = pax?.linkpath ?? header.linkName;
    pax = null;
    if ((header.mode & SPECIAL_MODE_BITS) !== 0) {
      refuse(`${path} has the setuid, setgid or sticky bit`);
    }
    const refused = REFUSED_TYPES.get(header.type);
    if (refused !== undefined) refuse(`${path} is ${refused}`);
    if (!KNOWN_TYPES.has(header.type)) {
      refuse(`${path} has the unknown type ${JSON.stringify(header.type)}`);
    }
    if (!isFile(header) && size !== 0) refuse(`${path} has contents, but is not a file`);
    await visit({ path, header, size, linkName });
    if (isFile(header)) await reader.skip(padding(size));
  }
}

function isFile(header: Header): boolean {
  return header.type === "0" || header.type === "\0";
}

async function unpackEntries(reader: ArchiveReader, unpacker: Unpacker, topFolder: string) {
  await walkEntries(reader, topFolder, async ({ path, header, size, linkName }) => {
    if (isFile(header)) await unpacker.file(path, header, size, reader);
    else if (header.type === "5") await unpacker.directory(path);
    else if (header.type === "2") await unpacker.symlink(path, linkName);
    else await unpacker.hardLink(path, entryPath(linkName, topFolder));
  });
}

/**
 * Unpacks a release tarball into `destination`, gunzipping it as a stream. Refuses, as
 * `unsafe-archive`, any entry outside `topFolder/`, a link that leaves it, a hard link to anything
 * but a file unpacked before it, devices, FIFOs, pax global headers, unknown types, setuid, setgid
 * or sticky bits, an entry given twice, more than `maxUnpackedBytes` gunzipped, anything but zero
 * padding after the archive's end, and a damaged or truncated archive. Files get 0755 when any
 * execute bit is set, else 0644; folders get 0755.
 */
export async function unpackRelease(options: UnpackOptions): Promise<void> {
  await prepareDestination(options.destination);
  await readArchive(options.tarball, options.maxUnpackedBytes, (reader) =>
    unpackEntries(reader, new Unpacker(options), options.topFolder),
  );
}

async function readArchive(
  tarball: string,
  maxUnpackedBytes: number | undefined,
  read: (reader: ArchiveReader) => Promise<void>,
): Promise<void> {
  const gunzip = createGunzip();
  // pipeline destroys the gunzip stream on a read error, which its iterator then throws.
  pipeline(createReadStream(tarball), gunzip, () => {});
  const reader = new ArchiveReader(gunzip, maxUnpackedBytes ?? DEFAULT_MAX_UNPACKED_BYTES);
  try {
    await read(reader);
    await reader.drain();
  } finally {
    gunzip.destroy();
  }
}

export interface ReadReleaseFileOptions {
  readonly tarball: string;
  /** The tarball's one top folder, such as `nothomealone-1.2.3-linux-x64`. */
  readonly topFolder: string;
  /** The file's path under the top folder, such as `server/drizzle/meta/_journal.json`. */
  readonly path: string;
  /** The most the file may hold. */
  readonly maxBytes: number;
  /** The most the whole tarball may gunzip to, 1 GiB when left out, as for `unpackRelease`. */
  readonly maxUnpackedBytes?: number;
}

/**
 * Reads one file of a release tarball without unpacking it, such as the new release's migration
 * journal before an update. The whole archive is walked with `unpackRelease`'s header checks, so a
 * damaged or unsafe tarball is refused here as there. Refuses, as `unsafe-archive`, a file that is
 * missing, given twice, not a regular file or larger than `maxBytes`.
 */
export async function readReleaseFile(options: ReadReleaseFileOptions): Promise<Buffer> {
  const wanted = `${options.topFolder}/${options.path}`;
  let contents: Buffer | undefined;
  await readArchive(options.tarball, options.maxUnpackedBytes, async (reader) => {
    await walkEntries(reader, options.topFolder, async ({ path, header, size }) => {
      if (path !== wanted) {
        if (isFile(header)) await reader.skip(size);
        return;
      }
      if (contents !== undefined) refuse(`${path} is in the tarball twice`);
      if (!isFile(header)) refuse(`${path} is not a file`);
      if (size > options.maxBytes) refuse(`${path} is larger than ${options.maxBytes} bytes`);
      contents = await reader.exactly(size);
    });
  });
  if (contents === undefined) refuse(`The tarball has no ${wanted}`);
  return contents;
}
