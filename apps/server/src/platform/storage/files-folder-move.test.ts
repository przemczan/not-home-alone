import {
  chmod,
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordingLogger, WARN } from "../../test-support/media.ts";
import { silentLogger } from "../../test-support/test-app.ts";
import { FILES_FOLDER_MARKER, nodeFilesFolderFs, type FilesFolderFs } from "./files-folder.ts";
import { FilesFolderNotMountedError, settleFilesFolder } from "./files-folder-move.ts";
import {
  NO_FILES_FOLDER_STATE,
  readFilesFolderState,
  writeFilesFolderState,
  type FilesFolderState,
} from "./files-folder-state.ts";

const SNAPSHOTS = ["manual-20261201T100000000Z", "daily-20261202T030000000Z"] as const;
/** What the fake other disk adds to the device of a folder on it. */
const OTHER_DISK = 1000;

/** Holds the data folder and every folder the files move to, so none is inside another. */
let base: string;
let dataFolder: string;
let stateFile: string;
let device: number;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "nothomealone-files-move-")));
  dataFolder = join(base, "data");
  stateFile = join(dataFolder, "files-folder.json");
  device = (await stat(base)).dev;
  await fillFilesFolder(dataFolder);
  await mkdir(join(dataFolder, "db"));
  await writeFile(join(dataFolder, "db", "nothomealone.sqlite"), "database");
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

/**
 * A files folder as the server leaves it: two read-only stored files, two snapshots linking them,
 * a dead snapshot run's folder and an upload being written.
 */
async function fillFilesFolder(folder: string): Promise<void> {
  await mkdir(join(folder, "files"), { recursive: true });
  await mkdir(join(folder, "files-incoming"));
  await writeFile(join(folder, "files-incoming", "upload"), "half an upload");
  for (const [name, content] of [
    ["file-a", "the first file"],
    ["file-b", "the second, longer file"],
  ] as const) {
    await writeFile(join(folder, "files", name), content);
    await chmod(join(folder, "files", name), 0o400);
  }
  for (const snapshot of SNAPSHOTS) {
    await mkdir(join(folder, "backups", snapshot, "files"), { recursive: true });
    await writeFile(join(folder, "backups", snapshot, "nothomealone.sqlite"), snapshot);
    await link(
      join(folder, "files", "file-a"),
      join(folder, "backups", snapshot, "files", "file-a"),
    );
  }
  await mkdir(join(folder, "backups", ".incoming-manual-20261203T100000000Z"), { recursive: true });
  await writeFile(join(folder, "backups", ".incoming-manual-20261203T100000000Z", "x"), "dead");
}

async function emptyFolder(name: string, ...entries: string[]): Promise<string> {
  const folder = join(base, name);
  await mkdir(folder, { recursive: true });
  for (const entry of entries) await writeFile(join(folder, entry), "");
  return folder;
}

function setState(state: Partial<FilesFolderState>): void {
  writeFilesFolderState(stateFile, { ...NO_FILES_FOLDER_STATE, ...state });
}

/** The node calls, with `folder` and everything in it on another disk. */
function onOtherDisk(folder: string, overrides: Partial<FilesFolderFs> = {}): FilesFolderFs {
  const isInside = (path: string) => path === folder || path.startsWith(`${folder}/`);
  return {
    ...nodeFilesFolderFs,
    stat: async (path) => {
      const stats = await nodeFilesFolderFs.stat(path);
      return isInside(path) ? { ...stats, device: stats.device + OTHER_DISK } : stats;
    },
    canLink: async (from, to) =>
      isInside(from) === isInside(to) && nodeFilesFolderFs.canLink(from, to),
    ...overrides,
  };
}

/** On another disk, as {@link onOtherDisk}, where every chmod inside `folder` is refused. */
function refusingModes(folder: string, onSmbShare: boolean): FilesFolderFs {
  return onOtherDisk(folder, {
    isSmbShare: (path) => Promise.resolve(onSmbShare && path === folder),
    setMode: (path, mode) =>
      path.startsWith(`${folder}/`)
        ? Promise.reject(Object.assign(new Error("refused"), { code: "EPERM" }))
        : nodeFilesFolderFs.setMode(path, mode),
  });
}

function settle(fs?: FilesFolderFs, logger = silentLogger): ReturnType<typeof settleFilesFolder> {
  return settleFilesFolder({
    dataFolder,
    stateFile,
    logger,
    ...(fs === undefined ? {} : { fs }),
  });
}

async function inodeOf(path: string): Promise<number> {
  return (await stat(path)).ino;
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/** Every stored file and snapshot is in `folder`, with its bytes, and the snapshots link the file. */
async function expectFilesIn(folder: string): Promise<void> {
  expect(await readFile(join(folder, "files", "file-a"), "utf8")).toBe("the first file");
  expect(await readFile(join(folder, "files", "file-b"), "utf8")).toBe("the second, longer file");
  expect((await stat(join(folder, "files", "file-a"))).mode & 0o777).toBe(0o400);
  const inode = await inodeOf(join(folder, "files", "file-a"));
  for (const snapshot of SNAPSHOTS) {
    expect(await readFile(join(folder, "backups", snapshot, "nothomealone.sqlite"), "utf8")).toBe(
      snapshot,
    );
    expect(await inodeOf(join(folder, "backups", snapshot, "files", "file-a"))).toBe(inode);
  }
}

/** The old files folder holds none of the files any more, and nothing a move left. */
async function expectEmptied(folder: string): Promise<void> {
  for (const name of ["files", "files-incoming", "backups", ".moving", FILES_FOLDER_MARKER]) {
    expect(await exists(join(folder, name)), name).toBe(false);
  }
}

/** The start kept the files in the data folder for `problem`, the wanted folder still pending. */
async function expectStayed(
  wanted: string,
  wantedDevice: number,
  problem: string,
  fs?: FilesFolderFs,
): Promise<void> {
  setState({ wanted: { folder: wanted, device: wantedDevice } });

  expect(await settle(fs)).toEqual({ filesRoot: dataFolder, problem });

  expect(readFilesFolderState(stateFile)).toEqual({
    inUse: null,
    wanted: { folder: wanted, device: wantedDevice },
    leftover: null,
  });
  await expectFilesIn(dataFolder);
}

describe("settleFilesFolder", () => {
  it("serves from the data folder when nothing is wanted", async () => {
    expect(await settle()).toEqual({ filesRoot: dataFolder, problem: null });
    expect(await exists(join(dataFolder, "files", "file-a"))).toBe(true);
  });

  it("serves from the folder in use when nothing is wanted", async () => {
    const inUse = await emptyFolder("disk", FILES_FOLDER_MARKER);
    setState({ inUse });

    expect(await settle()).toEqual({ filesRoot: inUse, problem: null });
  });

  it("links the files and snapshots into a folder on the same disk, then empties the old one", async () => {
    const wanted = await emptyFolder("disk");
    const inode = await inodeOf(join(dataFolder, "files", "file-a"));
    setState({ wanted: { folder: wanted, device } });

    expect(await settle()).toEqual({ filesRoot: wanted, problem: null });

    await expectFilesIn(wanted);
    // Linked, not copied.
    expect(await inodeOf(join(wanted, "files", "file-a"))).toBe(inode);
    expect(await exists(join(wanted, FILES_FOLDER_MARKER))).toBe(true);
    expect(await readdir(join(wanted, "backups"))).toEqual(expect.arrayContaining([...SNAPSHOTS]));
    expect(await readdir(join(wanted, "backups"))).toHaveLength(SNAPSHOTS.length);
    expect(await exists(join(wanted, ".moving"))).toBe(false);
    expect(readFilesFolderState(stateFile)).toEqual({
      inUse: wanted,
      wanted: null,
      leftover: null,
    });
    await expectEmptied(dataFolder);
    expect(await readFile(join(dataFolder, "db", "nothomealone.sqlite"), "utf8")).toBe("database");
  });

  it("copies the files to another disk, keeping the snapshots' links to them", async () => {
    const wanted = await emptyFolder("usb");
    const inode = await inodeOf(join(dataFolder, "files", "file-a"));
    setState({ wanted: { folder: wanted, device: device + OTHER_DISK } });

    expect(await settle(onOtherDisk(wanted))).toEqual({ filesRoot: wanted, problem: null });

    await expectFilesIn(wanted);
    // Copied: a new inode, which every snapshot links.
    expect(await inodeOf(join(wanted, "files", "file-a"))).not.toBe(inode);
    expect(readFilesFolderState(stateFile)).toEqual({
      inUse: wanted,
      wanted: null,
      leftover: null,
    });
    expect(await exists(join(wanted, ".moving"))).toBe(false);
    await expectEmptied(dataFolder);
  });

  it("copies the files to a folder mounted on its own, on the same disk", async () => {
    // As systemd's ReadWritePaths= mounts it: one device, but no link across.
    const wanted = await emptyFolder("srv");
    const inode = await inodeOf(join(dataFolder, "files", "file-a"));
    setState({ wanted: { folder: wanted, device } });
    const fs: FilesFolderFs = { ...nodeFilesFolderFs, canLink: () => Promise.resolve(false) };

    expect(await settle(fs)).toEqual({ filesRoot: wanted, problem: null });

    await expectFilesIn(wanted);
    expect(await inodeOf(join(wanted, "files", "file-a"))).not.toBe(inode);
    await expectEmptied(dataFolder);
  });

  it("moves the files to a CIFS/SMB share that refuses chmod, warning once", async () => {
    const wanted = await emptyFolder("nas");
    setState({ wanted: { folder: wanted, device: device + OTHER_DISK } });
    const { logger, lines } = recordingLogger();

    expect(await settle(refusingModes(wanted, true), logger)).toEqual({
      filesRoot: wanted,
      problem: null,
    });

    await expectFilesIn(wanted);
    expect(lines.filter((line) => line["level"] === WARN)).toEqual([
      expect.objectContaining({ folder: wanted, msg: expect.stringContaining("CIFS/SMB") }),
    ]);
  });

  it("stops the move when a chmod is refused off a CIFS/SMB share", async () => {
    const wanted = await emptyFolder("usb");

    await expectStayed(wanted, device + OTHER_DISK, "move-failed", refusingModes(wanted, false));
  });

  it("checks the room for a copy to a folder mounted on its own", async () => {
    const wanted = await emptyFolder("srv");
    const fs: FilesFolderFs = {
      ...nodeFilesFolderFs,
      canLink: () => Promise.resolve(false),
      freeBytes: () => Promise.resolve(10),
    };

    await expectStayed(wanted, device, "out-of-space", fs);
    expect(await readdir(wanted)).toEqual([]);
  });

  it("goes on with a move that stopped midway at the next start", async () => {
    const wanted = await emptyFolder("usb", FILES_FOLDER_MARKER);
    // An earlier start's copy, renamed in whole, and one left being written.
    await mkdir(join(wanted, "files"));
    await writeFile(join(wanted, "files", "file-a"), "the first file");
    await chmod(join(wanted, "files", "file-a"), 0o400);
    await mkdir(join(wanted, ".moving"));
    await writeFile(join(wanted, ".moving", "half"), "the sec");
    // A file of another size where file-b goes, and a file where `backups/` goes, which stops this
    // start's move.
    await writeFile(join(wanted, "files", "file-b"), "something else");
    await writeFile(join(wanted, "backups"), "");
    setState({ wanted: { folder: wanted, device: device + OTHER_DISK } });
    const fs = onOtherDisk(wanted);

    expect(await settle(fs)).toEqual({ filesRoot: dataFolder, problem: "move-failed" });
    expect(readFilesFolderState(stateFile).wanted).toEqual({
      folder: wanted,
      device: device + OTHER_DISK,
    });
    await expectFilesIn(dataFolder);
    // Stopped midway: `files/` is across, `backups/` isn't.
    expect(await readFile(join(wanted, "files", "file-b"), "utf8")).toBe("the second, longer file");

    await rm(join(wanted, "backups"));
    expect(await settle(fs)).toEqual({ filesRoot: wanted, problem: null });

    await expectFilesIn(wanted);
    expect(await exists(join(wanted, ".moving"))).toBe(false);
    expect(readFilesFolderState(stateFile).inUse).toBe(wanted);
    await expectEmptied(dataFolder);
  });

  it("moves the files back to the data folder, leaving its database and no marker", async () => {
    const inUse = await emptyFolder("disk");
    await fillFilesFolder(inUse);
    await writeFile(join(inUse, FILES_FOLDER_MARKER), "");
    await rm(join(dataFolder, "files"), { recursive: true });
    await rm(join(dataFolder, "backups"), { recursive: true });
    await rm(join(dataFolder, "files-incoming"), { recursive: true });
    setState({ inUse, wanted: { folder: dataFolder, device } });

    expect(await settle()).toEqual({ filesRoot: dataFolder, problem: null });

    await expectFilesIn(dataFolder);
    expect(await exists(join(dataFolder, FILES_FOLDER_MARKER))).toBe(false);
    expect(await readFile(join(dataFolder, "db", "nothomealone.sqlite"), "utf8")).toBe("database");
    expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
    await expectEmptied(inUse);
    expect(await exists(inUse)).toBe(true);
  });

  it("clears a wanted folder that is the one in use, moving nothing", async () => {
    setState({ wanted: { folder: dataFolder, device } });

    expect(await settle()).toEqual({ filesRoot: dataFolder, problem: null });
    expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
    await expectFilesIn(dataFolder);
  });

  describe("keeps the files where they are, saying why, when the wanted folder", () => {
    it("is missing", async () => {
      await expectStayed(join(base, "nowhere"), device, "missing");
    });

    it("is a file", async () => {
      const file = join(base, "file");
      await writeFile(file, "");
      await expectStayed(file, device, "missing");
    });

    it("is on another disk than it was chosen on: that disk isn't mounted", async () => {
      await expectStayed(await emptyFolder("usb"), device + OTHER_DISK, "not-mounted");
    });

    it("can't be written by the server", async () => {
      const wanted = await emptyFolder("usb");
      const fs: FilesFolderFs = {
        ...nodeFilesFolderFs,
        probeWrite: (folder) =>
          folder === wanted
            ? Promise.reject(Object.assign(new Error("denied"), { code: "EACCES" }))
            : nodeFilesFolderFs.probeWrite(folder),
      };
      await expectStayed(wanted, device, "not-writable", fs);
    });

    it("holds other files", async () => {
      await expectStayed(await emptyFolder("usb", "holiday.jpg"), device, "not-empty");
    });

    it("is on a disk without room for the files, writing nothing to it", async () => {
      const wanted = await emptyFolder("usb");
      const fs = onOtherDisk(wanted, { freeBytes: () => Promise.resolve(10) });

      await expectStayed(wanted, device + OTHER_DISK, "out-of-space", fs);
      expect(await readdir(wanted)).toEqual([]);
    });
  });

  it("counts only what a stopped move hasn't put in place against the free space", async () => {
    const wanted = await emptyFolder("usb", FILES_FOLDER_MARKER);
    await mkdir(join(wanted, "files"));
    await writeFile(join(wanted, "files", "file-b"), "the second, longer file");
    // Room for file-a and the snapshots' databases alone.
    const needed = "the first file".length + SNAPSHOTS.join("").length;
    const fs = onOtherDisk(wanted, { freeBytes: () => Promise.resolve(needed) });
    setState({ wanted: { folder: wanted, device: device + OTHER_DISK } });

    expect(await settle(fs)).toEqual({ filesRoot: wanted, problem: null });
    await expectFilesIn(wanted);
  });

  it("empties the folder an earlier move left, keeping the data folder's database", async () => {
    const inUse = await emptyFolder("disk", FILES_FOLDER_MARKER);
    setState({ inUse, leftover: dataFolder });

    expect(await settle()).toEqual({ filesRoot: inUse, problem: null });

    await expectEmptied(dataFolder);
    expect(await readFile(join(dataFolder, "db", "nothomealone.sqlite"), "utf8")).toBe("database");
    expect(readFilesFolderState(stateFile).leftover).toBeNull();
  });

  it("never empties the folder in use, whatever the state says", async () => {
    setState({ leftover: `${dataFolder}/` });

    expect(await settle()).toEqual({ filesRoot: dataFolder, problem: null });

    await expectFilesIn(dataFolder);
    expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
  });

  it("fails the start when the folder in use lacks its marker: its disk isn't mounted", async () => {
    setState({ inUse: await emptyFolder("usb") });

    await expect(settle()).rejects.toThrow(FilesFolderNotMountedError);
  });

  it("serves from the folder in use on another disk than it was chosen on", async () => {
    // The disks were found in another order at boot: the marker says it is the same folder.
    const inUse = await emptyFolder("usb", FILES_FOLDER_MARKER);
    setState({ inUse });

    expect(await settle(onOtherDisk(inUse))).toEqual({ filesRoot: inUse, problem: null });
  });

  it("fails the start when the folder in use is gone", async () => {
    setState({ inUse: join(base, "nowhere") });

    await expect(settle()).rejects.toThrow(FilesFolderNotMountedError);
  });
});
