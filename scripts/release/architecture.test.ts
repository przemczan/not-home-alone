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

  it("passes when Node and every native module are built for the architecture", async () => {
    await put("node/bin/node", AARCH64);
    await put("server/node_modules/.pnpm/a/addon.node", AARCH64);

    await expect(checkArchitecture(stage, "arm64")).resolves.toBeUndefined();
  });

  it("names every file built for another architecture", async () => {
    await put("node/bin/node", X86_64);
    await put("server/node_modules/.pnpm/a/addon.node", AARCH64);
    await put("server/node_modules/.pnpm/b/windows.node", Buffer.from("MZ not an ELF file"));

    const failure = checkArchitecture(stage, "x64");

    await expect(failure).rejects.toThrow(/a\/addon\.node is built for arm64/);
    await expect(failure).rejects.toThrow(
      /b\/windows\.node is not a 64-bit little-endian ELF file/,
    );
    await expect(failure).rejects.not.toThrow(/node\/bin\/node/);
  });

  it("checks the bundled Node", async () => {
    await put("node/bin/node", X86_64);

    await expect(checkArchitecture(stage, "arm64")).rejects.toThrow(
      /node\/bin\/node is built for x64/,
    );
  });
});
