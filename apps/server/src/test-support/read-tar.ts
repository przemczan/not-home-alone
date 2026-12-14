/** One entry of a tar archive, as {@link readTar} parses it back. */
export interface TarEntry {
  readonly name: string;
  readonly mode: number;
  readonly uid: number;
  readonly gid: number;
  readonly size: number;
  readonly mtime: number;
  readonly type: string;
  readonly magic: string;
  /** Whether the header's checksum matches its bytes. */
  readonly checksumOk: boolean;
  readonly data: Uint8Array;
}

export interface ParsedTar {
  readonly entries: readonly TarEntry[];
  /** Whether the archive ends with two zero blocks and nothing after them. */
  readonly endsWithTwoZeroBlocks: boolean;
}

const BLOCK = 512;

/** A small ustar reader for tests: regular files with octal numeric fields. */
export function readTar(bytes: Uint8Array): ParsedTar {
  const entries: TarEntry[] = [];
  let offset = 0;
  while (offset + BLOCK <= bytes.byteLength) {
    const header = bytes.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const entry = readHeader(header);
    const start = offset + BLOCK;
    entries.push({ ...entry, data: bytes.slice(start, start + entry.size) });
    offset = start + Math.ceil(entry.size / BLOCK) * BLOCK;
  }
  const rest = bytes.subarray(offset);
  return {
    entries,
    endsWithTwoZeroBlocks: rest.byteLength === 2 * BLOCK && rest.every((byte) => byte === 0),
  };
}

export function readHeader(header: Uint8Array): Omit<TarEntry, "data"> {
  const forSum = header.slice();
  forSum.fill(0x20, 148, 156);
  const sum = forSum.reduce((total, byte) => total + byte, 0);
  return {
    name: text(header, 0, 100),
    mode: octal(header, 100, 8),
    uid: octal(header, 108, 8),
    gid: octal(header, 116, 8),
    size: octal(header, 124, 12),
    mtime: octal(header, 136, 12),
    type: text(header, 156, 1),
    magic: text(header, 257, 6),
    checksumOk: octal(header, 148, 8) === sum,
  };
}

function text(header: Uint8Array, offset: number, length: number): string {
  const field = header.subarray(offset, offset + length);
  const end = field.indexOf(0);
  return new TextDecoder().decode(end === -1 ? field : field.subarray(0, end));
}

function octal(header: Uint8Array, offset: number, length: number): number {
  return Number.parseInt(text(header, offset, length).trim(), 8);
}
