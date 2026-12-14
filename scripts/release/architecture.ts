import { open, readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

export const architectures = ["x64", "arm64"] as const;
export type Architecture = (typeof architectures)[number];

export function isArchitecture(value: string): value is Architecture {
  return (architectures as readonly string[]).includes(value);
}

/** ELF `e_machine` of each architecture: EM_X86_64 and EM_AARCH64. */
const elfMachines: Readonly<Record<Architecture, number>> = { x64: 62, arm64: 183 };

const ELF_MAGIC = Buffer.from([0x7f, 0x45, 0x4c, 0x46]);
const ELF_CLASS_64 = 2;
const ELF_LITTLE_ENDIAN = 1;
/** e_ident (16 bytes), e_type (2), then e_machine (2). */
const ELF_HEADER_PREFIX = 20;

/** The bundled ffmpeg binaries, under the stage. */
export const ffmpegBinaries = ["ffmpeg/bin/ffmpeg", "ffmpeg/bin/ffprobe"] as const;

/**
 * The only libraries the bundled ffmpeg may need: glibc's, which every supported distribution has,
 * so ffmpeg loads with nothing else installed (docs/installation/decisions/0023-bundled-ffmpeg.md).
 */
export const glibcLibraries: readonly string[] = [
  "libc.so.6",
  "libm.so.6",
  "ld-linux-x86-64.so.2",
  "ld-linux-aarch64.so.1",
  "libpthread.so.0",
  "libdl.so.2",
  "librt.so.1",
];

/** The newest glibc the bundled ffmpeg may need: the oldest supported distribution's (0023). */
export const glibcCeiling = [2, 34] as const;

/** The architecture a 64-bit little-endian ELF header names, the bare `e_machine` if none of ours, or `undefined` for no such ELF. */
export function elfArchitecture(header: Uint8Array): Architecture | number | undefined {
  const bytes = Buffer.from(header.buffer, header.byteOffset, header.byteLength);
  if (bytes.length < ELF_HEADER_PREFIX || !bytes.subarray(0, 4).equals(ELF_MAGIC)) return undefined;
  if (bytes[4] !== ELF_CLASS_64 || bytes[5] !== ELF_LITTLE_ENDIAN) return undefined;
  const machine = bytes.readUInt16LE(18);
  return architectures.find((architecture) => elfMachines[architecture] === machine) ?? machine;
}

const SHT_DYNAMIC = 6;
const SHT_GNU_VERNEED = 0x6ffffffe;
const DT_NULL = 0n;
const DT_NEEDED = 1n;
const SECTION_HEADER_SIZE = 64;
const DYNAMIC_ENTRY_SIZE = 16;

/** Why an ELF file can't be read; any out-of-range read (a `RangeError`) means the same. */
class MalformedElf extends Error {}

interface Section {
  type: number;
  offset: number;
  size: number;
  link: number;
  info: number;
}

function sections(elf: Buffer): Section[] {
  const offset = Number(elf.readBigUInt64LE(0x28));
  const size = elf.readUInt16LE(0x3a);
  const count = elf.readUInt16LE(0x3c);
  if (offset === 0 || count === 0) throw new MalformedElf("has no section headers");
  if (size < SECTION_HEADER_SIZE) throw new MalformedElf("has section headers too small to read");
  return Array.from({ length: count }, (_, index) => {
    const at = offset + index * size;
    return {
      type: elf.readUInt32LE(at + 4),
      offset: Number(elf.readBigUInt64LE(at + 24)),
      size: Number(elf.readBigUInt64LE(at + 32)),
      link: elf.readUInt32LE(at + 40),
      info: elf.readUInt32LE(at + 44),
    };
  });
}

function contents(elf: Buffer, section: Section): Buffer {
  if (section.offset + section.size > elf.length) throw new MalformedElf("is truncated");
  return elf.subarray(section.offset, section.offset + section.size);
}

/** The string table a section's `sh_link` names. */
function linkedStrings(elf: Buffer, all: readonly Section[], section: Section): Buffer {
  const table = all[section.link];
  if (table === undefined) throw new MalformedElf("links a section to no string table");
  return contents(elf, table);
}

function string(table: Buffer, offset: number): string {
  const end = table.indexOf(0, offset);
  if (end === -1) throw new MalformedElf("names a string outside its string table");
  return table.toString("latin1", offset, end);
}

/** The `DT_NEEDED` libraries of the dynamic section. */
function neededLibraries(elf: Buffer, all: readonly Section[]): string[] {
  const dynamic = all.find((section) => section.type === SHT_DYNAMIC);
  if (dynamic === undefined) throw new MalformedElf("has no dynamic section");
  const entries = contents(elf, dynamic);
  const strings = linkedStrings(elf, all, dynamic);
  const needed: string[] = [];
  for (let at = 0; at + DYNAMIC_ENTRY_SIZE <= entries.length; at += DYNAMIC_ENTRY_SIZE) {
    const tag = entries.readBigInt64LE(at);
    if (tag === DT_NULL) break;
    if (tag === DT_NEEDED) needed.push(string(strings, Number(entries.readBigUInt64LE(at + 8))));
  }
  return needed;
}

/** The version names (`vna_name`) of one `Verneed` entry's chain of `Vernaux` entries. */
function auxiliaryVersions(table: Buffer, strings: Buffer, start: number, count: number): string[] {
  const names: string[] = [];
  for (let index = 0, at = start; index < count; index++) {
    names.push(string(strings, table.readUInt32LE(at + 8)));
    const next = table.readUInt32LE(at + 12);
    if (next === 0) break;
    at += next;
  }
  return names;
}

/** Every version the `.gnu.version_r` section needs, such as `GLIBC_2.34`; none without one. */
function neededVersions(elf: Buffer, all: readonly Section[]): string[] {
  const verneed = all.find((section) => section.type === SHT_GNU_VERNEED);
  if (verneed === undefined) return [];
  const table = contents(elf, verneed);
  const strings = linkedStrings(elf, all, verneed);
  const names: string[] = [];
  for (let index = 0, at = 0; index < verneed.info; index++) {
    const count = table.readUInt16LE(at + 2);
    names.push(...auxiliaryVersions(table, strings, at + table.readUInt32LE(at + 8), count));
    const next = table.readUInt32LE(at + 12);
    if (next === 0) break;
    at += next;
  }
  return names;
}

/** Whether a version is a `GLIBC_x.y[.z]` above {@link glibcCeiling}; other names are fine. */
function aboveGlibcCeiling(version: string): boolean {
  if (!/^GLIBC_\d+\.\d+(\.\d+)?$/.test(version)) return false;
  const parts = version.slice("GLIBC_".length).split(".").map(Number);
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index] ?? 0;
    const ceiling = glibcCeiling[index] ?? 0;
    if (part !== ceiling) return part > ceiling;
  }
  return false;
}

/** What makes a bundled ffmpeg binary need more than the glibc a release supports. */
function dependencyProblems(elf: Buffer): string[] {
  try {
    const all = sections(elf);
    const libraries = neededLibraries(elf, all)
      .filter((library) => !glibcLibraries.includes(library))
      .map((library) => `needs ${library}, which is not glibc's`);
    const versions = [...new Set(neededVersions(elf, all))]
      .filter(aboveGlibcCeiling)
      .map((version) => `needs ${version}, above the ${glibcCeiling.join(".")} a release supports`);
    return [...libraries, ...versions];
  } catch (error) {
    if (error instanceof MalformedElf) return [error.message];
    if (error instanceof RangeError) return ["is truncated or malformed"];
    throw error;
  }
}

async function readHeader(file: string): Promise<Buffer> {
  const handle = await open(file, "r");
  try {
    const header = Buffer.alloc(ELF_HEADER_PREFIX);
    const { bytesRead } = await handle.read(header, 0, ELF_HEADER_PREFIX, 0);
    return header.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** The bundled Node and every native module (`*.node`) under the stage; symbolic links aren't followed. */
async function nativeFiles(stage: string): Promise<string[]> {
  const entries = await readdir(stage, { recursive: true, withFileTypes: true });
  const modules = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".node"))
    .map((entry) => join(entry.parentPath, entry.name));
  return [join(stage, "node", "bin", "node"), ...modules].toSorted();
}

function architectureProblem(found: Architecture | number | undefined): string {
  return found === undefined
    ? "is not a 64-bit little-endian ELF file"
    : `is built for ${typeof found === "number" ? `ELF machine ${String(found)}` : found}`;
}

/** A file's whole bytes for ffmpeg, its header otherwise, or `undefined` when it is missing. */
async function readElf(file: string, whole: boolean): Promise<Buffer | undefined> {
  try {
    return whole ? await readFile(file) : await readHeader(file);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

async function fileProblems(
  file: string,
  architecture: Architecture,
  ffmpeg: boolean,
): Promise<string[]> {
  const bytes = await readElf(file, ffmpeg);
  if (bytes === undefined) return ["is missing"];
  const found = elfArchitecture(bytes);
  const problems = found === architecture ? [] : [architectureProblem(found)];
  if (ffmpeg && found !== undefined) problems.push(...dependencyProblems(bytes));
  return problems;
}

/**
 * Fails, naming each file, when the bundled Node, ffmpeg or any native module isn't a 64-bit ELF
 * for the given architecture, or ffmpeg needs more than glibc up to {@link glibcCeiling}, so a
 * release never ships a binary its machine can't load.
 */
export async function checkArchitecture(stage: string, architecture: Architecture): Promise<void> {
  const ffmpeg = ffmpegBinaries.map((binary) => join(stage, binary));
  const problems: string[] = [];
  for (const file of [...(await nativeFiles(stage)), ...ffmpeg]) {
    for (const problem of await fileProblems(file, architecture, ffmpeg.includes(file))) {
      problems.push(`  ${relative(stage, file)} ${problem}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`Files a ${architecture} release can't load:\n${problems.join("\n")}`);
  }
}
