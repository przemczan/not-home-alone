import { mkdir, mkdtemp, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FilesFolderRefusal } from "@nothomealone/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FILES_FOLDER_MARKER,
  FilesFolderRefusedError,
  FilesFolders,
  nodeFilesFolderFs,
  normaliseFolder,
  type BackupTargetFolder,
  type FilesFolderFs,
  type FilesFoldersDependencies,
} from "./files-folder.ts";
import {
  NO_FILES_FOLDER_STATE,
  readFilesFolderState,
  writeFilesFolderState,
  type FilesFolderState,
} from "./files-folder-state.ts";

/** Holds the data folder and every folder a test chooses, so none is inside another. */
let base: string;
let dataFolder: string;
let stateFile: string;
let device: number;

beforeEach(async () => {
  // Real, as tmpdir() may go through a link, which a choice refuses.
  base = await realpath(await mkdtemp(join(tmpdir(), "nothomealone-files-folder-")));
  dataFolder = join(base, "data");
  await mkdir(dataFolder);
  stateFile = join(dataFolder, "files-folder.json");
  device = (await stat(base)).dev;
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function filesFolders(
  options: Partial<Pick<FilesFoldersDependencies, "fs" | "startProblem">> & {
    readonly backupTarget?: BackupTargetFolder;
  } = {},
): FilesFolders {
  return new FilesFolders({
    dataFolder,
    stateFile,
    installMethod: "script",
    backupTarget: () => options.backupTarget,
    ...(options.startProblem === undefined ? {} : { startProblem: options.startProblem }),
    ...(options.fs === undefined ? {} : { fs: options.fs }),
  });
}

/** A new folder under the test's base folder, with the names given in it. */
async function folderWith(name: string, ...entries: string[]): Promise<string> {
  const folder = join(base, name);
  await mkdir(folder, { recursive: true });
  for (const entry of entries) await writeFile(join(folder, entry), "");
  return folder;
}

function setState(state: Partial<FilesFolderState>): void {
  writeFilesFolderState(stateFile, { ...NO_FILES_FOLDER_STATE, ...state });
}

async function refusalOf(choice: Promise<unknown>): Promise<readonly FilesFolderRefusal[]> {
  const refusal = await choice.then(
    () => undefined,
    (error: unknown) => error,
  );
  if (!(refusal instanceof FilesFolderRefusedError)) {
    throw new Error("The folder wasn't refused", { cause: refusal });
  }
  return refusal.reasons;
}

/** A rejection as the system gives one for a folder the server's user can't use. */
function denied(): Promise<never> {
  return Promise.reject(Object.assign(new Error("permission denied"), { code: "EACCES" }));
}

/** The node calls, with every call on `folder` refused as the server's user would be. */
function unwritable(folder: string): FilesFolderFs {
  return {
    ...nodeFilesFolderFs,
    list: (path) => (path === folder ? denied() : nodeFilesFolderFs.list(path)),
    probeWrite: (path) => (path === folder ? denied() : nodeFilesFolderFs.probeWrite(path)),
  };
}

describe("FilesFolders.current", () => {
  it("answers the data folder in use and nothing pending at first", async () => {
    expect(await filesFolders().current()).toEqual({
      inUse: dataFolder,
      isDataFolder: true,
      wanted: null,
      accessNeeded: false,
      problem: null,
      freeSpaceBytes: expect.any(Number),
      installMethod: "script",
    });
  });

  it("answers the start's problem only while a folder is wanted", async () => {
    expect((await filesFolders({ startProblem: "not-mounted" }).current()).problem).toBeNull();
    setState({ wanted: { folder: await folderWith("disk"), device } });
    expect((await filesFolders({ startProblem: "not-mounted" }).current()).problem).toBe(
      "not-mounted",
    );
  });

  it("answers null free space when it can't be read", async () => {
    const fs: FilesFolderFs = {
      ...nodeFilesFolderFs,
      freeBytes: () => Promise.reject(new Error("statfs failed")),
    };
    expect((await filesFolders({ fs }).current()).freeSpaceBytes).toBeNull();
  });

  it("reads the data folder without its trailing separator", async () => {
    const folders = new FilesFolders({
      dataFolder: `${dataFolder}/`,
      stateFile,
      installMethod: "container",
      backupTarget: () => undefined,
    });
    expect(await folders.current()).toMatchObject({ inUse: dataFolder, isDataFolder: true });
  });
});

describe("FilesFolders.choose", () => {
  it("keeps an empty folder for the next start, with its disk", async () => {
    const folder = await folderWith("disk");

    const answer = await filesFolders().choose(folder);

    expect(answer).toMatchObject({ inUse: dataFolder, wanted: folder, accessNeeded: false });
    expect(readFilesFolderState(stateFile)).toEqual({
      inUse: null,
      wanted: { folder, device },
      leftover: null,
    });
  });

  it("keeps the folder without `.`, `..`, doubled or trailing separators", async () => {
    const folder = await folderWith("disk");

    const answer = await filesFolders().choose(`${base}/./other/..//disk/`);

    expect(answer.wanted).toBe(folder);
  });

  it.each([
    ["only lost+found", ["lost+found"]],
    ["the marker a move left", [FILES_FOLDER_MARKER, "files"]],
  ])("accepts a folder holding %s", async (_case, entries) => {
    const folder = await folderWith("disk");
    for (const entry of entries) await mkdir(join(folder, entry));

    expect((await filesFolders().choose(folder)).wanted).toBe(folder);
  });

  it("keeps a folder the server can't write yet, saying access is needed", async () => {
    const folder = await folderWith("disk", "anything");
    const folders = filesFolders({ fs: unwritable(folder) });

    const answer = await folders.choose(folder);

    // Not refused as not empty: the server can't list it, and the start checks it again.
    expect(answer).toMatchObject({ wanted: folder, accessNeeded: true });
    expect(readFilesFolderState(stateFile).wanted).toEqual({ folder, device });
  });

  it("cancels a pending move when the folder in use is chosen", async () => {
    const folders = filesFolders();
    await folders.choose(await folderWith("disk"));

    const answer = await folders.choose(`${dataFolder}/`);

    expect(answer).toMatchObject({ inUse: dataFolder, wanted: null });
    expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
  });

  it("cancels a pending move when the chosen folder in use isn't the data folder", async () => {
    const inUse = await folderWith("in-use", FILES_FOLDER_MARKER);
    setState({ inUse, wanted: { folder: dataFolder, device } });

    const answer = await filesFolders().choose(inUse);

    expect(answer).toMatchObject({ inUse, isDataFolder: false, wanted: null });
  });

  it("wants the data folder back when it is chosen while another is in use", async () => {
    const inUse = await folderWith("in-use", FILES_FOLDER_MARKER);
    setState({ inUse });

    const answer = await filesFolders().choose(dataFolder);

    expect(answer).toMatchObject({ inUse, wanted: dataFolder });
  });

  describe("refuses", () => {
    it("a path that isn't absolute", async () => {
      expect(await refusalOf(filesFolders().choose("srv/files"))).toEqual(["not-absolute"]);
    });

    it.each(["/", "//", "/srv/.."])("the root folder, as %s", async (path) => {
      expect(await refusalOf(filesFolders().choose(path))).toEqual(["root"]);
    });

    it("a folder that doesn't exist", async () => {
      expect(await refusalOf(filesFolders().choose(join(base, "nowhere")))).toEqual(["missing"]);
    });

    it("a path under a file", async () => {
      const file = join(base, "file");
      await writeFile(file, "");
      expect(await refusalOf(filesFolders().choose(join(file, "below")))).toEqual(["missing"]);
    });

    it("a folder behind one the server may not enter", async () => {
      const folder = await folderWith("media/someone/disk");
      const fs: FilesFolderFs = {
        ...nodeFilesFolderFs,
        stat: (path) => (path === folder ? denied() : nodeFilesFolderFs.stat(path)),
      };

      expect(await refusalOf(filesFolders({ fs }).choose(folder))).toEqual(["not-reachable"]);
      expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
    });

    it("a file", async () => {
      const file = join(base, "file");
      await writeFile(file, "");
      expect(await refusalOf(filesFolders().choose(file))).toEqual(["not-a-folder"]);
    });

    it("a folder reached through a symbolic link", async () => {
      const folder = await folderWith("disk");
      const linked = join(base, "linked");
      await symlink(folder, linked);
      expect(await refusalOf(filesFolders().choose(linked))).toEqual(["symbolic-link"]);
      expect(await refusalOf(filesFolders().choose(join(linked, ".")))).toEqual(["symbolic-link"]);
    });

    it("a folder inside the data folder, or holding it", async () => {
      const inside = join(dataFolder, "files-elsewhere");
      await mkdir(inside);
      expect(await refusalOf(filesFolders().choose(inside))).toEqual(["inside-data-folder"]);
      expect(await refusalOf(filesFolders().choose(base))).toEqual(["inside-data-folder"]);
    });

    it("a folder inside the files folder in use, or holding it", async () => {
      const inUse = await folderWith("disk/in-use", FILES_FOLDER_MARKER);
      setState({ inUse });
      const inside = await folderWith("disk/in-use/deeper");

      expect(await refusalOf(filesFolders().choose(inside))).toEqual(["inside-files-folder"]);
      expect(await refusalOf(filesFolders().choose(join(base, "disk")))).toEqual([
        "inside-files-folder",
      ]);
    });

    it("a folder inside the backup target, or holding it", async () => {
      const target = await folderWith("usb/backups");
      const backupTarget = { folder: target, device: device + 1 };
      const inside = await folderWith("usb/backups/files");

      expect(await refusalOf(filesFolders({ backupTarget }).choose(inside))).toEqual([
        "inside-backup-target",
      ]);
      expect(await refusalOf(filesFolders({ backupTarget }).choose(join(base, "usb")))).toEqual([
        "inside-backup-target",
      ]);
    });

    it("a folder on the backup target's disk", async () => {
      const backupTarget = { folder: await folderWith("backups"), device };
      const folder = await folderWith("disk");

      expect(await refusalOf(filesFolders({ backupTarget }).choose(folder))).toEqual([
        "backup-target-disk",
      ]);
    });

    it("a folder holding other files", async () => {
      const folder = await folderWith("disk", "holiday.jpg");
      expect(await refusalOf(filesFolders().choose(folder))).toEqual(["not-empty"]);
    });

    it("without changing what was pending", async () => {
      const folders = filesFolders();
      const wanted = await folderWith("disk");
      await folders.choose(wanted);

      await refusalOf(folders.choose(await folderWith("full", "holiday.jpg")));

      expect(readFilesFolderState(stateFile).wanted).toEqual({ folder: wanted, device });
    });
  });
});

describe("FilesFolders.useDataFolder", () => {
  it("cancels a pending move while the data folder is in use", async () => {
    const folders = filesFolders();
    await folders.choose(await folderWith("disk"));

    expect(await folders.useDataFolder()).toMatchObject({ inUse: dataFolder, wanted: null });
    expect(readFilesFolderState(stateFile)).toEqual(NO_FILES_FOLDER_STATE);
  });

  it("wants the data folder back while another is in use", async () => {
    const inUse = await folderWith("in-use", FILES_FOLDER_MARKER);
    setState({
      inUse,
      wanted: { folder: await folderWith("x"), device },
    });

    const answer = await filesFolders().useDataFolder();

    expect(answer).toMatchObject({ inUse, isDataFolder: false, wanted: dataFolder });
    expect(readFilesFolderState(stateFile).wanted).toEqual({ folder: dataFolder, device });
  });
});

describe("FilesFolders.folders", () => {
  it("answers the folder in use, and the wanted one too while one is pending", async () => {
    const folders = filesFolders();
    expect(folders.folders()).toEqual([dataFolder]);
    const wanted = await folderWith("disk");
    await folders.choose(wanted);
    expect(folders.folders()).toEqual([dataFolder, wanted]);
  });
});

describe("FilesFolders.suggestions", () => {
  beforeEach(async () => {
    for (const name of ["media", "Archive", ".hidden", "backups"]) {
      await mkdir(join(base, "list", name), { recursive: true });
    }
    await writeFile(join(base, "list", "notes.txt"), "");
    await symlink(join(base, "list", "media"), join(base, "list", "linked-media"));
    await symlink(join(base, "list", "notes.txt"), join(base, "list", "linked-notes"));
  });

  it("answers the subfolders of the folder up to the last `/`, sorted, by name only", async () => {
    const answer = await filesFolders().suggestions(`${join(base, "list")}/`, 10);

    expect(answer).toEqual({
      path: `${join(base, "list")}/`,
      folders: ["Archive", "backups", "linked-media", "media"],
      truncated: false,
    });
  });

  it("answers only those holding the part typed, those starting with it first", async () => {
    const answer = await filesFolders().suggestions(join(base, "list", "me"), 10);

    expect(answer).toEqual({
      path: `${join(base, "list")}/`,
      folders: ["media", "linked-media"],
      truncated: false,
    });
  });

  it("answers hidden folders only when the part typed starts with a `.`", async () => {
    const answer = await filesFolders().suggestions(`${join(base, "list")}/.h`, 10);

    expect(answer.folders).toEqual([".hidden"]);
  });

  it("answers at most the number asked, saying there are more", async () => {
    const answer = await filesFolders().suggestions(`${join(base, "list")}/`, 2);

    expect(answer).toMatchObject({ folders: ["Archive", "backups"], truncated: true });
  });

  it("cuts after the folders starting with the part typed", async () => {
    const answer = await filesFolders().suggestions(join(base, "list", "m"), 1);

    expect(answer).toMatchObject({ folders: ["media"], truncated: true });
  });

  it("answers no folders for a folder that doesn't exist or can't be read", async () => {
    const missing = join(base, "nowhere");
    expect(await filesFolders().suggestions(`${missing}/`, 10)).toEqual({
      path: `${missing}/`,
      folders: [],
      truncated: false,
    });
    const list = join(base, "list");
    const fs: FilesFolderFs = {
      ...nodeFilesFolderFs,
      listFolders: () => Promise.reject(Object.assign(new Error("denied"), { code: "EACCES" })),
    };
    expect(await filesFolders({ fs }).suggestions(`${list}/`, 10)).toEqual({
      path: `${list}/`,
      folders: [],
      truncated: false,
    });
  });

  it.each(["/", "/tm", "//", "/srv/../", "tm"])("lists `/` itself for %s", async (path) => {
    const answer = await filesFolders().suggestions(path, 500);

    expect(answer.path).toBe("/");
    expect(answer.folders).toContain("tmp");
  });

  it("answers the folder listed without `..`", async () => {
    const answer = await filesFolders().suggestions(`${base}/list/media/../`, 10);

    expect(answer.path).toBe(`${join(base, "list")}/`);
    expect(answer.folders).toContain("media");
  });
});

describe("normaliseFolder", () => {
  it.each([
    ["/srv/files/", "/srv/files"],
    ["/srv//files", "/srv/files"],
    ["/srv/./other/../files", "/srv/files"],
    ["/", "/"],
    ["//", "/"],
  ])("normalises %s to %s", (path, normalised) => {
    expect(normaliseFolder(path)).toBe(normalised);
  });
});
