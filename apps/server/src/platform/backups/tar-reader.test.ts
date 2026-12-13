import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArchiveRefusedError, readBackupArchive, type ArchiveEntry } from "./tar-reader.ts";
import { openTarFile, tarHeader, TarWriter } from "./tar-writer.ts";

const MTIME = new Date("2026-12-12T03:00:00.000Z");
const FIRST_ID = "0f8e3b2a-7c1d-4e5f-9a0b-1c2d3e4f5a6b";
const SECOND_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const MANIFEST = {
  format: 1,
  release: "1.2.3",
  takenAt: "2026-12-12T03:00:00.000Z",
  kind: "daily",
};
const KEY = new Uint8Array(32).fill(9);
const END = new Uint8Array(1024);

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const manifestBytes = (manifest: object = MANIFEST): Uint8Array => encode(JSON.stringify(manifest));

/** The header's checksum written again after its bytes were patched. */
function resign(header: Uint8Array): Uint8Array {
  header.fill(0x20, 148, 156);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.set(encode(`${sum.toString(8).padStart(6, "0")}\0 `), 148);
  return header;
}

interface RawEntry {
  readonly name: string;
  readonly body?: Uint8Array;
  readonly patch?: (header: Uint8Array) => void;
}

/** One raw entry: a ustar header, patched and signed again, its body and padding. */
function raw({ name, body = new Uint8Array(0), patch }: RawEntry): Uint8Array {
  const header = tarHeader({
    name,
    size: body.byteLength,
    mode: 0o600,
    uid: 0,
    gid: 0,
    mtime: MTIME,
  });
  patch?.(header);
  resign(header);
  const padded = new Uint8Array(header.byteLength + Math.ceil(body.byteLength / 512) * 512);
  padded.set(header, 0);
  padded.set(body, header.byteLength);
  return padded;
}

function join2(parts: readonly Uint8Array[]): Uint8Array {
  return Buffer.concat(parts);
}

const typeflag =
  (type: string) =>
  (header: Uint8Array): void => {
    header[156] = type.charCodeAt(0);
  };

const manifestEntry = raw({ name: "backup.json", body: manifestBytes() });
const databaseEntry = raw({ name: "nothomealone.sqlite", body: encode("db") });
const keyEntry = raw({ name: "secret.key", body: KEY });
const wholeArchive = (...middle: Uint8Array[]): Uint8Array[] => [
  manifestEntry,
  databaseEntry,
  ...middle,
  keyEntry,
  END,
];

interface Collected {
  readonly kind: ArchiveEntry["kind"];
  readonly id?: string;
  readonly bytes?: Uint8Array;
  readonly manifest?: unknown;
}

describe("readBackupArchive", () => {
  let folder: string;
  let path: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nha-tar-reader-"));
    path = join(folder, "archive.tar");
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function collect(readBodies = true): Promise<Collected[]> {
    const entries: Collected[] = [];
    await readBackupArchive(path, async (entry) => {
      if (entry.kind === "manifest") {
        entries.push({ kind: entry.kind, manifest: entry.manifest });
      } else if (entry.kind === "secret-key") {
        entries.push({ kind: entry.kind, bytes: entry.key });
      } else {
        const id = entry.kind === "file" ? entry.id : undefined;
        if (!readBodies) {
          entries.push({ kind: entry.kind, ...(id === undefined ? {} : { id }) });
          return;
        }
        const chunks: Uint8Array[] = [];
        for await (const chunk of entry.body) chunks.push(chunk);
        const bytes = Buffer.concat(chunks);
        entries.push({ kind: entry.kind, ...(id === undefined ? {} : { id }), bytes });
      }
    });
    return entries;
  }

  /** The message of the refusal reading the archive ends in. */
  async function refusal(): Promise<string> {
    const error: unknown = await collect().then(
      () => undefined,
      (caught: unknown) => caught,
    );
    if (!(error instanceof ArchiveRefusedError)) throw new Error("The archive was not refused");
    return error.message;
  }

  async function writeRaw(...parts: readonly Uint8Array[]): Promise<void> {
    await writeFile(path, join2(parts));
  }

  async function writeReal(big: Uint8Array): Promise<void> {
    const writer = new TarWriter(await openTarFile(path), { uid: 1, gid: 1, mtime: MTIME });
    await writer.addBytes("backup.json", manifestBytes());
    await writer.addBytes("nothomealone.sqlite", encode("database bytes"));
    await writer.addBytes(`files/${FIRST_ID}`, big);
    await writer.addBytes(`files/${SECOND_ID}`, new Uint8Array(0));
    await writer.addBytes("secret.key", KEY);
    await writer.finish();
  }

  it("reads what the writer wrote, a file of several chunks included", async () => {
    const big = new Uint8Array(3 * 1024 * 1024 + 17).map((_, index) => index % 251);
    await writeReal(big);

    const entries = await collect();

    expect(entries.map(({ kind, id }) => [kind, id])).toEqual([
      ["manifest", undefined],
      ["database", undefined],
      ["file", FIRST_ID],
      ["file", SECOND_ID],
      ["secret-key", undefined],
    ]);
    expect(entries[0]?.manifest).toEqual(MANIFEST);
    expect(Buffer.from(entries[1]?.bytes ?? []).toString()).toBe("database bytes");
    expect(Buffer.compare(Buffer.from(entries[2]?.bytes ?? []), Buffer.from(big))).toBe(0);
    expect(entries[3]?.bytes?.byteLength).toBe(0);
    expect(entries[4]?.bytes).toEqual(Buffer.from(KEY));
  });

  it("skips a body the handler doesn't read and still gives the next entries", async () => {
    await writeReal(new Uint8Array(5000).fill(1));

    const entries = await collect(false);

    expect(entries.map(({ kind }) => kind)).toEqual([
      "manifest",
      "database",
      "file",
      "file",
      "secret-key",
    ]);
  });

  it("ignores a files/ directory entry", async () => {
    await writeRaw(
      manifestEntry,
      raw({ name: "files/", patch: typeflag("5") }),
      ...wholeArchive().slice(1),
    );

    expect((await collect()).map(({ kind }) => kind)).toEqual([
      "manifest",
      "database",
      "secret-key",
    ]);
  });

  it("accepts a single end block and a GNU base-256 size", async () => {
    const database = raw({
      name: "nothomealone.sqlite",
      body: encode("db"),
      patch: (header) => {
        header.fill(0, 124, 136);
        header[124] = 0x80;
        header[135] = 2;
      },
    });
    await writeRaw(manifestEntry, database, keyEntry, new Uint8Array(512));

    const entries = await collect();

    expect(Buffer.from(entries[1]?.bytes ?? []).toString()).toBe("db");
  });

  it("joins a ustar prefix to the name", async () => {
    const prefixed = raw({
      name: FIRST_ID,
      body: encode("x"),
      patch: (header) => header.set(encode("files"), 345),
    });
    await writeRaw(...wholeArchive(prefixed));

    expect((await collect()).map(({ id }) => id)).toContain(FIRST_ID);
  });

  it("passes on an error the handler throws and a missing file's error", async () => {
    await writeRaw(...wholeArchive());

    await expect(
      readBackupArchive(path, () => Promise.reject(new RangeError("handler failed"))),
    ).rejects.toThrow(RangeError);
    await expect(
      readBackupArchive(join(folder, "none.tar"), async () => undefined),
    ).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  describe("refuses", () => {
    it.each([
      ["a parent folder", "../x"],
      ["an absolute name", "/etc/passwd"],
      ["a ./ prefix", "./backup.json"],
      ["an unknown name", "other.txt"],
      ["a nested path", `files/sub/${FIRST_ID}`],
      ["a bad id", "files/not-an-id"],
    ])("%s", async (_label, name) => {
      await writeRaw(...wholeArchive(raw({ name, body: encode("x") })));

      await expect(refusal()).resolves.toMatch(/unsafe entry/);
    });

    it.each([
      ["a hard link", "1"],
      ["a symlink", "2"],
      ["a character device", "3"],
      ["a block device", "4"],
      ["a fifo", "6"],
      ["a pax header", "x"],
      ["a global pax header", "g"],
      ["a GNU long name", "L"],
      ["an unknown type", "Z"],
    ])("%s", async (_label, type) => {
      await writeRaw(...wholeArchive(raw({ name: `files/${FIRST_ID}`, patch: typeflag(type) })));

      await expect(refusal()).resolves.toMatch(/isn't a plain file/);
    });

    it("a directory other than files/", async () => {
      await writeRaw(manifestEntry, raw({ name: "etc/", patch: typeflag("5") }), END);

      await expect(refusal()).resolves.toMatch(/unsafe entry/);
    });

    it("a bad checksum", async () => {
      const header = raw({ name: "backup.json", body: manifestBytes() });
      header[0] = "c".charCodeAt(0);
      await writeRaw(header, END);

      await expect(refusal()).resolves.toMatch(/damaged header/);
    });

    it("a size that isn't a number", async () => {
      const entry = raw({ name: "backup.json", patch: (header) => header.fill(0xff, 124, 136) });
      await writeRaw(entry, END);

      await expect(refusal()).resolves.toMatch(/unreadable size/);
    });

    it("a truncated body", async () => {
      const whole = join2(
        wholeArchive(raw({ name: `files/${FIRST_ID}`, body: new Uint8Array(3000) })),
      );
      // Manifest and database take two blocks each, then the file's header and 100 bytes of body.
      await writeFile(path, whole.subarray(0, 512 * 5 + 100));

      await expect(refusal()).resolves.toMatch(/truncated/);
    });

    it("a truncated header", async () => {
      await writeRaw(manifestEntry, databaseEntry, keyEntry, new Uint8Array(100).fill(1));

      await expect(refusal()).resolves.toMatch(/truncated/);
    });

    it("an archive without end blocks", async () => {
      await writeRaw(manifestEntry, databaseEntry, keyEntry);

      await expect(refusal()).resolves.toMatch(/end-of-archive/);
    });

    it("a key that isn't 32 bytes", async () => {
      await writeRaw(
        manifestEntry,
        databaseEntry,
        raw({ name: "secret.key", body: new Uint8Array(31) }),
        END,
      );

      await expect(refusal()).resolves.toMatch(/key that isn't 32 bytes/);
    });

    it("a manifest that isn't first", async () => {
      await writeRaw(databaseEntry, manifestEntry, keyEntry, END);

      await expect(refusal()).resolves.toMatch(/doesn't start with backup\.json/);
    });

    it("a format this release doesn't read", async () => {
      const manifest = raw({
        name: "backup.json",
        body: manifestBytes({ ...MANIFEST, format: 2 }),
      });
      await writeRaw(manifest, databaseEntry, keyEntry, END);

      await expect(refusal()).resolves.toMatch(/isn't one this release reads/);
    });

    it("a manifest with a bad date or kind", async () => {
      const manifest = raw({
        name: "backup.json",
        body: manifestBytes({ ...MANIFEST, takenAt: "yesterday", kind: "weekly" }),
      });
      await writeRaw(manifest, databaseEntry, keyEntry, END);

      await expect(refusal()).resolves.toMatch(/isn't a valid manifest/);
    });

    it("a manifest over 64 KiB", async () => {
      const manifest = raw({ name: "backup.json", body: new Uint8Array(64 * 1024 + 1) });
      await writeRaw(manifest, databaseEntry, keyEntry, END);

      await expect(refusal()).resolves.toMatch(/too large/);
    });

    it("a duplicate database", async () => {
      await writeRaw(manifestEntry, databaseEntry, databaseEntry, keyEntry, END);

      await expect(refusal()).resolves.toMatch(/nothomealone\.sqlite twice/);
    });

    it("a missing key", async () => {
      await writeRaw(manifestEntry, databaseEntry, END);

      await expect(refusal()).resolves.toMatch(/isn't a whole NotHomeAlone archive/);
    });
  });
});
