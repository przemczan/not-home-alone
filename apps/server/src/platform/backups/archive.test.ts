import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTar } from "../../test-support/read-tar.ts";
import { silentLogger } from "../../test-support/test-app.ts";
import { listArchives, writeArchive, type ArchiveDependencies } from "./archive.ts";
import { DEFAULT_BACKUP_RETENTION } from "./backup-retention-store.ts";
import {
  ArchiveFailedError,
  type BackupTarget,
  type Snapshot,
  type TargetProblem,
} from "./backup-types.ts";
import { archiveName, fileTimestamp } from "./layout.ts";
import { nodeTargetFs, type TargetFs } from "./target.ts";

const TAKEN_AT = new Date("2026-12-12T03:00:00.000Z");
const SECRET_KEY = new Uint8Array(32).map((_, index) => (index * 37 + 11) % 256);
const FILE_IDS = ["b2c3d4e5-0000-4000-8000-000000000002", "a1b2c3d4-0000-4000-8000-000000000001"];
const OWNER = { uid: 4321, gid: 8765 };

function systemError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

describe("writeArchive", () => {
  let root: string;
  let snapshot: Snapshot;
  let target: BackupTarget;
  let checked: { neededBytes: number } | undefined;
  let problem: TargetProblem | undefined;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "nha-archive-"));
    const path = join(root, "backups", `daily-${fileTimestamp(TAKEN_AT)}`);
    await mkdir(join(path, "files"), { recursive: true });
    await writeFile(join(path, "nothomealone.sqlite"), "SQLite format 3\0database");
    for (const [index, id] of FILE_IDS.entries()) {
      await writeFile(join(path, "files", id), `file ${index}`.repeat(200));
      await chmod(join(path, "files", id), 0o444);
    }
    snapshot = {
      name: `daily-${fileTimestamp(TAKEN_AT)}`,
      kind: "daily",
      takenAt: TAKEN_AT,
      path,
      bytes: 2048,
    };
    const folder = join(root, "target");
    await mkdir(folder);
    target = { folder, device: 1, changedAt: TAKEN_AT };
    checked = undefined;
    problem = undefined;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  function dependencies(fs?: TargetFs): ArchiveDependencies {
    return {
      targets: {
        check: async (_target, neededBytes) => {
          checked = { neededBytes };
          return problem;
        },
      },
      secretKey: SECRET_KEY,
      release: "2026.12.1",
      retention: () => DEFAULT_BACKUP_RETENTION,
      owner: OWNER,
      logger: silentLogger,
      ...(fs === undefined ? {} : { fs }),
    };
  }

  it("writes the manifest, the database, the files in order and the secret key, mode 0600", async () => {
    const archive = await writeArchive(dependencies(), target, snapshot);

    const path = join(target.folder, "nothomealone-20261212T030000000Z.tar");
    expect(archive).toEqual({
      name: "nothomealone-20261212T030000000Z.tar",
      takenAt: TAKEN_AT,
      path,
      bytes: (await stat(path)).size,
    });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(target.folder)).toEqual(["nothomealone-20261212T030000000Z.tar"]);
    expect(checked?.neededBytes).toBeGreaterThan(snapshot.bytes + 5 * 512);

    const parsed = readTar(new Uint8Array(await readFile(path)));
    expect(parsed.endsWithTwoZeroBlocks).toBe(true);
    expect(parsed.entries.map((entry) => entry.name)).toEqual([
      "backup.json",
      "nothomealone.sqlite",
      `files/${FILE_IDS[1]}`,
      `files/${FILE_IDS[0]}`,
      "secret.key",
    ]);
    for (const entry of parsed.entries) {
      expect(entry).toMatchObject({ mode: 0o600, ...OWNER, checksumOk: true, type: "0" });
    }
    const [manifest, database, first, second, key] = parsed.entries;
    expect(JSON.parse(new TextDecoder().decode(manifest?.data))).toEqual({
      format: 1,
      release: "2026.12.1",
      takenAt: "2026-12-12T03:00:00.000Z",
      kind: "daily",
    });
    expect(new TextDecoder().decode(database?.data)).toBe("SQLite format 3\0database");
    expect(new TextDecoder().decode(first?.data)).toBe("file 1".repeat(200));
    expect(new TextDecoder().decode(second?.data)).toBe("file 0".repeat(200));
    expect(key?.data).toEqual(SECRET_KEY);
  });

  it("throws the target's problem and writes nothing when the check finds one", async () => {
    problem = "not-mounted";

    const error: unknown = await writeArchive(dependencies(), target, snapshot).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(ArchiveFailedError);
    expect(error).toMatchObject({ problem: "not-mounted", skipped: true });
    expect(await readdir(target.folder)).toEqual([]);
  });

  it("removes the partial archive and answers out-of-space when the disk fills", async () => {
    let partialSeen = false;
    const fullDisk: TargetFs = {
      ...nodeTargetFs,
      createPrivateFile: async (path) => {
        const sink = await nodeTargetFs.createPrivateFile(path);
        let writes = 0;
        return {
          ...sink,
          write: async (bytes) => {
            writes += 1;
            if (writes > 3) {
              partialSeen = (await readdir(target.folder)).some((name) =>
                name.endsWith(".partial"),
              );
              throw systemError("ENOSPC");
            }
            await sink.write(bytes);
          },
        };
      },
    };

    const error: unknown = await writeArchive(dependencies(fullDisk), target, snapshot).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(ArchiveFailedError);
    expect(error).toMatchObject({ problem: "out-of-space", skipped: false });
    expect(partialSeen).toBe(true);
    expect(await readdir(target.folder)).toEqual([]);
  });

  it.each([
    ["EROFS", "not-writable"],
    ["EACCES", "not-writable"],
    ["EIO", undefined],
  ])("answers %s on the target as %s", async (code, expected) => {
    const failing: TargetFs = {
      ...nodeTargetFs,
      createPrivateFile: async () => {
        throw systemError(code);
      },
    };

    await expect(writeArchive(dependencies(failing), target, snapshot)).rejects.toMatchObject({
      name: "ArchiveFailedError",
      problem: expected,
    });
  });

  it("answers target-missing when the folder disappears during the write", async () => {
    const vanishing: TargetFs = {
      ...nodeTargetFs,
      createPrivateFile: async (path) => {
        await rm(target.folder, { recursive: true });
        return nodeTargetFs.createPrivateFile(path);
      },
    };

    await expect(writeArchive(dependencies(vanishing), target, snapshot)).rejects.toMatchObject({
      problem: "target-missing",
    });
  });

  it("blames no target problem on a snapshot file that is missing", async () => {
    await rm(join(snapshot.path, "nothomealone.sqlite"));

    await expect(writeArchive(dependencies(), target, snapshot)).rejects.toMatchObject({
      name: "ArchiveFailedError",
      problem: undefined,
    });
    expect(await readdir(target.folder)).toEqual([]);
  });

  it("keeps the newest 7 archives, and the admin's other files", async () => {
    for (let day = 1; day <= 7; day += 1) {
      await writeFile(
        join(target.folder, archiveName(new Date(Date.UTC(2026, 11, day, 3)))),
        "old",
      );
    }
    await writeFile(join(target.folder, "notes.txt"), "mine");

    await writeArchive(dependencies(), target, snapshot);

    const archives = await listArchives(target.folder);
    expect(archives.map((archive) => archive.takenAt.toISOString())).toEqual([
      "2026-12-12T03:00:00.000Z",
      "2026-12-07T03:00:00.000Z",
      "2026-12-06T03:00:00.000Z",
      "2026-12-05T03:00:00.000Z",
      "2026-12-04T03:00:00.000Z",
      "2026-12-03T03:00:00.000Z",
      "2026-12-02T03:00:00.000Z",
    ]);
    expect(await readdir(target.folder)).toContain("notes.txt");
  });

  it("answers the archive and logs a warning when older archives can't be removed", async () => {
    // The oldest is a folder, which removing as a file fails on.
    await mkdir(join(target.folder, archiveName(new Date(Date.UTC(2026, 11, 1, 3)))));
    for (let day = 2; day <= 8; day += 1) {
      await writeFile(
        join(target.folder, archiveName(new Date(Date.UTC(2026, 11, day, 3)))),
        "old",
      );
    }
    const warn = vi.spyOn(silentLogger, "warn");

    const archive = await writeArchive(dependencies(), target, snapshot);

    expect(archive.name).toBe("nothomealone-20261212T030000000Z.tar");
    expect(await readdir(target.folder)).toContain(archive.name);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ archive: archive.name }),
      "Older archives could not be removed",
    );
  });
});

describe("listArchives", () => {
  it("lists archives newest first with their sizes, leaving out partial and other files", async () => {
    const folder = await mkdtemp(join(tmpdir(), "nha-archives-"));
    try {
      const older = archiveName(new Date("2026-12-10T03:00:00.000Z"));
      const newer = archiveName(new Date("2026-12-11T03:00:00.000Z"));
      await writeFile(join(folder, older), "12345");
      await writeFile(join(folder, newer), "1");
      await writeFile(join(folder, `${archiveName(TAKEN_AT)}.partial`), "x");
      await writeFile(join(folder, "other.tar"), "x");

      expect(await listArchives(folder)).toEqual([
        {
          name: newer,
          takenAt: new Date("2026-12-11T03:00:00.000Z"),
          path: join(folder, newer),
          bytes: 1,
        },
        {
          name: older,
          takenAt: new Date("2026-12-10T03:00:00.000Z"),
          path: join(folder, older),
          bytes: 5,
        },
      ]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
