import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dataPaths, ensureDataFolders } from "./paths.ts";

describe("data paths", () => {
  let dataDir: string;
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "nothomealone-paths-"));
  });
  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it("lays out the database, backups, files, incoming files, media work and maps inside DATA_DIR", () => {
    expect(dataPaths("/var/lib/nothomealone")).toEqual({
      database: "/var/lib/nothomealone/db/nothomealone.sqlite",
      backups: "/var/lib/nothomealone/backups",
      files: "/var/lib/nothomealone/files",
      filesIncoming: "/var/lib/nothomealone/files-incoming",
      mediaWork: "/var/lib/nothomealone/media-work",
      maps: "/var/lib/nothomealone/maps",
      lock: "/var/lib/nothomealone/nothomealone.lock",
      restoreMarker: "/var/lib/nothomealone/restore-in-progress",
    });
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
      paths.maps,
    ]) {
      expect((await stat(folder)).mode & 0o777).toBe(0o700);
    }
  });
});
