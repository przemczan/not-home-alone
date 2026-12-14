import { execFileSync } from "node:child_process";
import { appendFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readHeader, readTar } from "../../test-support/read-tar.ts";
import {
  MAX_OCTAL_SIZE,
  openTarFile,
  tarHeader,
  TarNameError,
  TarWriter,
  type TarSink,
} from "./tar-writer.ts";

const MTIME = new Date("2026-12-12T03:00:00.000Z");
const OWNER = { uid: 1234, gid: 5678 };

function hasTar(): boolean {
  try {
    execFileSync("tar", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("TarWriter", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nha-tar-"));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function writeSample(): Promise<{ path: string; bytes: number; big: Uint8Array }> {
    const big = new Uint8Array(1500).map((_, index) => index % 251);
    await writeFile(join(folder, "big"), big);
    await writeFile(join(folder, "empty"), "");
    const path = join(folder, "out.tar");
    const writer = new TarWriter(await openTarFile(path), { ...OWNER, mtime: MTIME });
    await writer.addBytes("backup.json", new TextEncoder().encode('{"a":1}'));
    await writer.addFile("files/0f8e3b2a-7c1d-4e5f-9a0b-1c2d3e4f5a6b", join(folder, "big"));
    await writer.addFile("empty", join(folder, "empty"));
    await writer.addBytes("block", new Uint8Array(512).fill(7));
    await writer.finish();
    return { path, bytes: writer.bytesWritten, big };
  }

  it("writes ustar entries with their names, sizes, owner, mode 0600 and checksums", async () => {
    const { path, bytes, big } = await writeSample();
    const archive = new Uint8Array(await readFile(path));
    const parsed = readTar(archive);

    expect(archive.byteLength).toBe(bytes);
    expect(archive.byteLength % 512).toBe(0);
    expect(parsed.endsWithTwoZeroBlocks).toBe(true);
    expect(
      parsed.entries.map(({ name, size, mode, uid, gid, mtime, type, magic, checksumOk }) => ({
        name,
        size,
        mode,
        uid,
        gid,
        mtime,
        type,
        magic,
        checksumOk,
      })),
    ).toEqual(
      [
        ["backup.json", 7],
        ["files/0f8e3b2a-7c1d-4e5f-9a0b-1c2d3e4f5a6b", 1500],
        ["empty", 0],
        ["block", 512],
      ].map(([name, size]) => ({
        name,
        size,
        mode: 0o600,
        uid: 1234,
        gid: 5678,
        mtime: MTIME.getTime() / 1000,
        type: "0",
        magic: "ustar",
        checksumOk: true,
      })),
    );
    expect(new TextDecoder().decode(parsed.entries[0]?.data)).toBe('{"a":1}');
    expect(parsed.entries[1]?.data).toEqual(big);
    expect(parsed.entries[3]?.data).toEqual(new Uint8Array(512).fill(7));
  });

  it("creates the file with mode 0600 and never over an existing one", async () => {
    const { path } = await writeSample();

    expect((await stat(path)).mode & 0o777).toBe(0o600);
    await expect(openTarFile(path)).rejects.toMatchObject({ code: "EEXIST" });
  });

  it.skipIf(!hasTar())("is read by the system's tar", async () => {
    const { path } = await writeSample();

    const listed = execFileSync("tar", ["-tf", path], { encoding: "utf8" });
    expect(listed.trim().split("\n")).toEqual([
      "backup.json",
      "files/0f8e3b2a-7c1d-4e5f-9a0b-1c2d3e4f5a6b",
      "empty",
      "block",
    ]);
  });

  it("fails when a file grows while it is written", async () => {
    const source = join(folder, "growing");
    await writeFile(source, "abc");
    let grown = false;
    const sink: TarSink = {
      write: async () => {
        if (!grown) {
          grown = true;
          await appendFile(source, "more");
        }
      },
      sync: async () => undefined,
      close: async () => undefined,
    };
    const writer = new TarWriter(sink, { ...OWNER, mtime: MTIME });

    await expect(writer.addFile("growing", source)).rejects.toThrow(/grew/);
  });

  it("fails when a file shrinks while it is written", async () => {
    const source = join(folder, "shrinking");
    await writeFile(source, "abcdef");
    let shrunk = false;
    const sink: TarSink = {
      write: async () => {
        if (!shrunk) {
          shrunk = true;
          await writeFile(source, "");
        }
      },
      sync: async () => undefined,
      close: async () => undefined,
    };
    const writer = new TarWriter(sink, { ...OWNER, mtime: MTIME });

    await expect(writer.addFile("shrinking", source)).rejects.toThrow(/shrank/);
  });
});

describe("tarHeader", () => {
  const fields = { name: "a", size: 0, mode: 0o600, uid: 0, gid: 0, mtime: MTIME };

  it("refuses an empty name or one over 100 bytes", () => {
    expect(() => tarHeader({ ...fields, name: "x".repeat(100) })).not.toThrow();
    expect(() => tarHeader({ ...fields, name: "x".repeat(101) })).toThrow(TarNameError);
    expect(() => tarHeader({ ...fields, name: "é".repeat(51) })).toThrow(TarNameError);
    expect(() => tarHeader({ ...fields, name: "" })).toThrow(TarNameError);
  });

  it("writes the size in octal up to 8 GiB - 1", () => {
    const header = tarHeader({ ...fields, size: MAX_OCTAL_SIZE });

    expect(new TextDecoder().decode(header.subarray(124, 136))).toBe("77777777777\0");
    expect(readHeader(header).checksumOk).toBe(true);
  });

  it("writes a size of 8 GiB or more in base-256", () => {
    const size = 8 * 1024 ** 3 + 5;
    const header = tarHeader({ ...fields, size });
    const field = header.subarray(124, 136);

    expect(field[0]).toBe(0x80);
    let value = 0n;
    for (const byte of field.subarray(1)) value = (value << 8n) | BigInt(byte);
    expect(value).toBe(BigInt(size));
    expect(readHeader(header).checksumOk).toBe(true);
  });
});
