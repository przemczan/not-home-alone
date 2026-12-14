import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkArchitecture, elfArchitecture } from "./architecture.ts";

/** The first bytes of a 64-bit little-endian ELF shared object for the given `e_machine`. */
function elfHeader(machine: number): Buffer {
  const header = Buffer.alloc(64);
  Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]).copy(header);
  header.writeUInt16LE(3, 16);
  header.writeUInt16LE(machine, 18);
  return header;
}

const X86_64 = elfHeader(62);
const AARCH64 = elfHeader(183);

/** A string table of the names, and each name's offset in it. */
function stringTable(names: readonly string[]): { table: Buffer; offsets: Map<string, number> } {
  const offsets = new Map<string, number>();
  let table = Buffer.alloc(1);
  for (const name of names) {
    if (offsets.has(name)) continue;
    offsets.set(name, table.length);
    table = Buffer.concat([table, Buffer.from(`${name}\0`, "latin1")]);
  }
  return { table, offsets };
}

/** A `.dynamic` of the `DT_NEEDED` entries, ending with `DT_NULL`. */
function dynamicSection(libraries: readonly string[], offsets: Map<string, number>): Buffer {
  const dynamic = Buffer.alloc((libraries.length + 1) * 16);
  for (const [index, library] of libraries.entries()) {
    dynamic.writeBigInt64LE(1n, index * 16);
    dynamic.writeBigUInt64LE(BigInt(offsets.get(library) ?? 0), index * 16 + 8);
  }
  return dynamic;
}

/** A `.gnu.version_r` of one `Verneed` (for libc.so.6) and a `Vernaux` per version. */
function verneedSection(versions: readonly string[], offsets: Map<string, number>): Buffer {
  const verneed = Buffer.alloc(16 + versions.length * 16);
  verneed.writeUInt16LE(1, 0);
  verneed.writeUInt16LE(versions.length, 2);
  verneed.writeUInt32LE(offsets.get("libc.so.6") ?? 0, 4);
  verneed.writeUInt32LE(16, 8);
  for (const [index, version] of versions.entries()) {
    const at = 16 + index * 16;
    verneed.writeUInt32LE(offsets.get(version) ?? 0, at + 8);
    verneed.writeUInt32LE(index === versions.length - 1 ? 0 : 16, at + 12);
  }
  return verneed;
}

function sectionHeader(type: number, offset: number, size: number, link = 0, info = 0): Buffer {
  const header = Buffer.alloc(64);
  header.writeUInt32LE(type, 4);
  header.writeBigUInt64LE(BigInt(offset), 24);
  header.writeBigUInt64LE(BigInt(size), 32);
  header.writeUInt32LE(link, 40);
  header.writeUInt32LE(info, 44);
  return header;
}

/**
 * A minimal dynamically linked ELF: the header, then `.dynstr`, `.dynamic` and `.gnu.version_r`,
 * then their section headers (with the null one first), as a stripped ffmpeg keeps them.
 */
function dynamicElf(
  machine: number,
  libraries: readonly string[],
  versions: readonly string[],
): Buffer {
  const { table, offsets } = stringTable(["libc.so.6", ...libraries, ...versions]);
  const dynamic = dynamicSection(libraries, offsets);
  const verneed = verneedSection(versions, offsets);
  const dynstrAt = 64;
  const dynamicAt = dynstrAt + table.length;
  const verneedAt = dynamicAt + dynamic.length;
  const sectionsAt = verneedAt + verneed.length;
  const header = elfHeader(machine);
  header.writeBigUInt64LE(BigInt(sectionsAt), 0x28);
  header.writeUInt16LE(64, 0x3a);
  header.writeUInt16LE(4, 0x3c);
  return Buffer.concat([
    header,
    table,
    dynamic,
    verneed,
    sectionHeader(0, 0, 0),
    sectionHeader(3, dynstrAt, table.length),
    sectionHeader(6, dynamicAt, dynamic.length, 1),
    sectionHeader(0x6ffffffe, verneedAt, verneed.length, 1, 1),
  ]);
}

const X86_64_LIBRARIES = ["libm.so.6", "libc.so.6", "ld-linux-x86-64.so.2"];
const AARCH64_LIBRARIES = ["libm.so.6", "libc.so.6", "ld-linux-aarch64.so.1"];
const VERSIONS = ["GLIBC_2.2.5", "GLIBC_2.17", "GLIBC_2.34", "GLIBC_PRIVATE"];

const FFMPEG_X86_64 = dynamicElf(62, X86_64_LIBRARIES, VERSIONS);
const FFMPEG_AARCH64 = dynamicElf(183, AARCH64_LIBRARIES, VERSIONS);

describe("elfArchitecture", () => {
  it("reads x86-64 and AArch64 headers", () => {
    expect(elfArchitecture(X86_64)).toBe("x64");
    expect(elfArchitecture(AARCH64)).toBe("arm64");
  });

  it("gives another machine's number", () => {
    expect(elfArchitecture(elfHeader(40))).toBe(40);
  });

  it("refuses what isn't a 64-bit little-endian ELF", () => {
    expect(elfArchitecture(Buffer.from("MZ\x90\x00 a Windows DLL"))).toBeUndefined();
    const header32 = elfHeader(62);
    header32[4] = 1;
    expect(elfArchitecture(header32)).toBeUndefined();
    expect(elfArchitecture(X86_64.subarray(0, 10))).toBeUndefined();
  });
});

describe("checkArchitecture", () => {
  let stage: string;

  beforeEach(async () => {
    stage = await mkdtemp(join(tmpdir(), "nothomealone-elf-"));
  });

  afterEach(async () => {
    await rm(stage, { recursive: true, force: true });
  });

  async function put(path: string, bytes: Buffer): Promise<void> {
    await mkdir(dirname(join(stage, path)), { recursive: true });
    await writeFile(join(stage, path), bytes);
  }

  async function putFfmpeg(ffmpeg: Buffer, ffprobe = ffmpeg): Promise<void> {
    await put("ffmpeg/bin/ffmpeg", ffmpeg);
    await put("ffmpeg/bin/ffprobe", ffprobe);
  }

  it("passes when Node, ffmpeg and every native module are built for the architecture", async () => {
    await put("node/bin/node", AARCH64);
    await put("server/node_modules/.pnpm/a/addon.node", AARCH64);
    await putFfmpeg(FFMPEG_AARCH64);

    await expect(checkArchitecture(stage, "arm64")).resolves.toBeUndefined();
  });

  it("passes an x64 stage", async () => {
    await put("node/bin/node", X86_64);
    await putFfmpeg(FFMPEG_X86_64);

    await expect(checkArchitecture(stage, "x64")).resolves.toBeUndefined();
  });

  it("names every file built for another architecture", async () => {
    await put("node/bin/node", X86_64);
    await put("server/node_modules/.pnpm/a/addon.node", AARCH64);
    await put("server/node_modules/.pnpm/b/windows.node", Buffer.from("MZ not an ELF file"));
    await putFfmpeg(FFMPEG_X86_64);

    const failure = checkArchitecture(stage, "x64");

    await expect(failure).rejects.toThrow(/a\/addon\.node is built for arm64/);
    await expect(failure).rejects.toThrow(
      /b\/windows\.node is not a 64-bit little-endian ELF file/,
    );
    await expect(failure).rejects.not.toThrow(/node\/bin\/node|ffmpeg\/bin/);
  });

  it("checks the bundled Node", async () => {
    await put("node/bin/node", X86_64);
    await putFfmpeg(FFMPEG_AARCH64);

    await expect(checkArchitecture(stage, "arm64")).rejects.toThrow(
      /node\/bin\/node is built for x64/,
    );
  });

  it("checks ffmpeg's architecture", async () => {
    await put("node/bin/node", AARCH64);
    await putFfmpeg(FFMPEG_AARCH64, FFMPEG_X86_64);

    const failure = checkArchitecture(stage, "arm64");

    await expect(failure).rejects.toThrow(/ffmpeg\/bin\/ffprobe is built for x64/);
    await expect(failure).rejects.not.toThrow(/ffmpeg\/bin\/ffmpeg /);
  });

  it("names a library ffmpeg needs that isn't glibc's", async () => {
    await put("node/bin/node", X86_64);
    await putFfmpeg(dynamicElf(62, [...X86_64_LIBRARIES, "libz.so.1"], VERSIONS), FFMPEG_X86_64);

    const failure = checkArchitecture(stage, "x64");

    await expect(failure).rejects.toThrow(
      /ffmpeg\/bin\/ffmpeg needs libz\.so\.1, which is not glibc's/,
    );
    await expect(failure).rejects.not.toThrow(/ffprobe/);
  });

  it("names a glibc version above 2.34", async () => {
    await put("node/bin/node", AARCH64);
    await putFfmpeg(
      FFMPEG_AARCH64,
      dynamicElf(183, AARCH64_LIBRARIES, [...VERSIONS, "GLIBC_2.35", "GLIBC_2.34.1"]),
    );

    const failure = checkArchitecture(stage, "arm64");

    await expect(failure).rejects.toThrow(
      /ffmpeg\/bin\/ffprobe needs GLIBC_2\.35, above the 2\.34 a release supports/,
    );
    await expect(failure).rejects.toThrow(/ffprobe needs GLIBC_2\.34\.1,/);
    await expect(failure).rejects.not.toThrow(/GLIBC_2\.(34|17)\b,|GLIBC_PRIVATE/);
  });

  it("names a missing or truncated ffmpeg", async () => {
    await put("node/bin/node", X86_64);
    await put("ffmpeg/bin/ffmpeg", FFMPEG_X86_64.subarray(0, 100));

    const failure = checkArchitecture(stage, "x64");

    await expect(failure).rejects.toThrow(/ffmpeg\/bin\/ffmpeg is truncated or malformed/);
    await expect(failure).rejects.toThrow(/ffmpeg\/bin\/ffprobe is missing/);
  });
});
