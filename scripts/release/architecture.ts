import { open, readdir } from "node:fs/promises";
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

/** The architecture a 64-bit little-endian ELF header names, the bare `e_machine` if none of ours, or `undefined` for no such ELF. */
export function elfArchitecture(header: Uint8Array): Architecture | number | undefined {
  const bytes = Buffer.from(header.buffer, header.byteOffset, header.byteLength);
  if (bytes.length < ELF_HEADER_PREFIX || !bytes.subarray(0, 4).equals(ELF_MAGIC)) return undefined;
  if (bytes[4] !== ELF_CLASS_64 || bytes[5] !== ELF_LITTLE_ENDIAN) return undefined;
  const machine = bytes.readUInt16LE(18);
  return architectures.find((architecture) => elfMachines[architecture] === machine) ?? machine;
}

async function readHeader(file: string): Promise<Uint8Array> {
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

/**
 * Fails, naming each file, when the bundled Node or any native module isn't a 64-bit ELF for the
 * given architecture, so a release never ships a binary its machine can't load.
 */
export async function checkArchitecture(stage: string, architecture: Architecture): Promise<void> {
  const problems: string[] = [];
  for (const file of await nativeFiles(stage)) {
    const found = elfArchitecture(await readHeader(file));
    if (found === architecture) continue;
    const what =
      found === undefined
        ? "is not a 64-bit little-endian ELF file"
        : `is built for ${typeof found === "number" ? `ELF machine ${String(found)}` : found}`;
    problems.push(`  ${relative(stage, file)} ${what}`);
  }
  if (problems.length > 0) {
    throw new Error(`Files of the wrong architecture for ${architecture}:\n${problems.join("\n")}`);
  }
}
