// A small ustar and pax writer for the unpacker's tests: it writes whatever it is told, including
// what a safe tarball never holds.
import { gzipSync } from "node:zlib";

export interface TarEntry {
  readonly name: string;
  /** The type flag: "0" file (the default), "1" hard link, "2" symlink, "5" folder, and so on. */
  readonly type?: string;
  readonly mode?: number;
  readonly content?: string | Buffer;
  readonly linkName?: string;
  /** The ustar prefix field, joined to the name with a slash. */
  readonly prefix?: string;
  /** Records for a pax `x` header written just before the entry. */
  readonly pax?: Readonly<Record<string, string>>;
  /** The header's size field, the content's length when left out. */
  readonly size?: number;
  /** The header's 12-byte size field as raw bytes, such as GNU's base-256 form. */
  readonly sizeField?: Buffer;
  /** Changes the header after its checksum is written, so the checksum no longer matches. */
  readonly corrupt?: boolean;
  /** The magic and version, `ustar\0` and `00` when left out. */
  readonly magic?: string;
}

const BLOCK = 512;

function put(block: Buffer, offset: number, length: number, value: string): void {
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length > length) throw new RangeError(`${value} doesn't fit in ${length} bytes`);
  bytes.copy(block, offset);
}

function putOctal(block: Buffer, offset: number, length: number, value: number): void {
  put(block, offset, length, `${value.toString(8).padStart(length - 1, "0")}\0`);
}

function header(entry: TarEntry, size: number): Buffer {
  const block = Buffer.alloc(BLOCK);
  const type = entry.type ?? "0";
  put(block, 0, 100, entry.name);
  putOctal(block, 100, 8, entry.mode ?? (type === "5" ? 0o755 : 0o644));
  putOctal(block, 108, 8, 0);
  putOctal(block, 116, 8, 0);
  putOctal(block, 124, 12, size);
  entry.sizeField?.copy(block, 124, 0, 12);
  putOctal(block, 136, 12, 1_700_000_000);
  block.write(type, 156, "latin1");
  put(block, 157, 100, entry.linkName ?? "");
  block.write(entry.magic ?? "ustar\u000000", 257, "latin1");
  put(block, 265, 32, "root");
  put(block, 297, 32, "root");
  put(block, 345, 155, entry.prefix ?? "");
  block.fill(0x20, 148, 156);
  const sum = block.reduce((total, byte) => total + byte, 0);
  put(block, 148, 8, `${sum.toString(8).padStart(6, "0")}\0 `);
  if (entry.corrupt === true) block[0] = (block[0] ?? 0) ^ 1;
  return block;
}

function padded(data: Buffer): Buffer {
  return Buffer.concat([data, Buffer.alloc((BLOCK - (data.length % BLOCK)) % BLOCK)]);
}

/** One pax record, `<length> <key>=<value>\n`, the length counting itself. */
export function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  let length = Buffer.byteLength(body) + 1;
  while (String(length).length + Buffer.byteLength(body) !== length) length += 1;
  return `${length}${body}`;
}

function paxHeader(records: Readonly<Record<string, string>>): Buffer {
  const data = Buffer.from(
    Object.entries(records)
      .map(([key, value]) => paxRecord(key, value))
      .join(""),
  );
  return Buffer.concat([
    header({ name: "PaxHeaders/entry", type: "x" }, data.length),
    padded(data),
  ]);
}

/** The entries as an uncompressed tar archive, ending in two zero blocks unless `end` is false. */
export function tar(entries: readonly TarEntry[], { end = true } = {}): Buffer {
  const parts = entries.flatMap((entry) => {
    const content = Buffer.from(entry.content ?? "");
    return [
      ...(entry.pax === undefined ? [] : [paxHeader(entry.pax)]),
      header(entry, entry.size ?? content.length),
      padded(content),
    ];
  });
  return Buffer.concat([...parts, ...(end ? [Buffer.alloc(BLOCK * 2)] : [])]);
}

export function tarGz(entries: readonly TarEntry[], options: { end?: boolean } = {}): Buffer {
  return gzipSync(tar(entries, options));
}
