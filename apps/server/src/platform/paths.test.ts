import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configuredDataPaths, dataPaths, ensureDataFolders } from "./paths.ts";
import { writeFilesFolderState } from "./storage/files-folder-state.ts";

describe("data paths", () => {
  let dataDir: string;
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "nothomealone-paths-"));
  });
  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("lays out the database, backups, files, incoming files, media and snapshot work and maps inside DATA_DIR", () => {
    expect(dataPaths("/var/lib/nothomealone")).toEqual({
      database: "/var/lib/nothomealone/db/nothomealone.sqlite",
      backups: "/var/lib/nothomealone/backups",
      files: "/var/lib/nothomealone/files",
      filesIncoming: "/var/lib/nothomealone/files-incoming",
      mediaWork: "/var/lib/nothomealone/media-work",
      snapshotWork: "/var/lib/nothomealone/snapshot-work",
      maps: "/var/lib/nothomealone/maps",
      lock: "/var/lib/nothomealone/nothomealone.lock",
      restoreMarker: "/var/lib/nothomealone/restore-in-progress",
      filesFolderState: "/var/lib/nothomealone/files-folder.json",
      filesRoot: "/var/lib/nothomealone",
    });
  });

  it("puts the files, incoming files and snapshots in a chosen files folder", () => {
    const paths = dataPaths("/var/lib/nothomealone", "/mnt/disk/files");
    expect(paths).toMatchObject({
      database: "/var/lib/nothomealone/db/nothomealone.sqlite",
      backups: "/mnt/disk/files/backups",
      files: "/mnt/disk/files/files",
      filesIncoming: "/mnt/disk/files/files-incoming",
      mediaWork: "/var/lib/nothomealone/media-work",
      snapshotWork: "/var/lib/nothomealone/snapshot-work",
    });
  });

  it("takes the files folder in use from the state file, never the wanted one", () => {
    expect(configuredDataPaths(dataDir)).toEqual(dataPaths(dataDir));
    writeFilesFolderState(dataPaths(dataDir).filesFolderState, {
      inUse: "/mnt/disk/files",
      wanted: { folder: "/mnt/other/files", device: 2 },
      leftover: null,
    });

    expect(configuredDataPaths(dataDir)).toEqual(dataPaths(dataDir, "/mnt/disk/files"));
  });

  it("creates the folders readable by the owner alone", async () => {
    const paths = dataPaths(join(dataDir, "data"));
    ensureDataFolders(paths);
    ensureDataFolders(paths);
    for (const folder of [
      dirname(paths.database),
      paths.backups,
      paths.files,
      paths.filesIncoming,
      paths.mediaWork,
      paths.snapshotWork,
      paths.maps,
    ]) {
      expect((await stat(folder)).mode & 0o777).toBe(0o700);
    }
  });
});
