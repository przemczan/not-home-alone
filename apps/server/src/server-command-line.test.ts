import type { FilesFolder } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import {
  InvalidMapArea,
  MapDownloadRunning,
  NotEnoughSpace,
  type InstalledMapFile,
  type MapArea,
  type MapSize,
} from "./modules/location/index.ts";
import {
  BackupBusyError,
  BackupTargetRefusedError,
  SnapshotFailedError,
  type BackupTarget,
  type Snapshot,
} from "./platform/backups/index.ts";
import { FilesFolderRefusedError } from "./platform/storage/files-folder.ts";
import { commandOf, runCommand, type Command } from "./server-command-line.ts";
import type { ServerCommands } from "./server-commands.ts";

const snapshot: Snapshot = {
  name: "manual-20261213T101500000Z",
  kind: "manual",
  takenAt: new Date("2026-12-13T10:15:00.000Z"),
  path: "/var/lib/nothomealone/backups/manual-20261213T101500000Z",
  bytes: 4096,
};

const size: MapSize = {
  bytes: 512_300_000,
  freeBytes: 20_100_000_000,
  reserveBytes: 100_000_000,
  buildDate: "2026-12-01",
};

const mapFile: InstalledMapFile = {
  area: { region: { kind: "country", code: "PL", detail: "zoom-12" }, world: true },
  buildDate: "2026-12-01",
  sourceUrl: "https://build.protomaps.com/20261201.pmtiles",
  bytes: 512_300_000,
  downloadedAt: "2026-12-13T10:20:00.000Z",
};

const DATA_FOLDER = "/var/lib/nothomealone";

function filesFolder(inUse: string, wanted: string | null, accessNeeded = false): FilesFolder {
  return {
    inUse,
    isDataFolder: inUse === DATA_FOLDER,
    wanted,
    accessNeeded,
    problem: null,
    freeSpaceBytes: 1024,
    installMethod: "script",
  };
}

function target(folder: string): BackupTarget {
  return { folder, device: 2049, changedAt: new Date("2026-12-13T10:00:00.000Z") };
}

/** Server commands that answer as a test sets them, recording the backup target they're given. */
function fakeCommands(overrides: Partial<ServerCommands> = {}): ServerCommands & {
  readonly current: () => BackupTarget | undefined;
} {
  let current: BackupTarget | undefined;
  return {
    setupLink: () => ({ url: "https://home.example/setup/abc", expiresAt: new Date() }),
    resetAdmin: () =>
      Promise.resolve({ url: "https://home.example/reset/abc", expiresAt: new Date() }),
    backup: () => Promise.resolve(snapshot),
    setBackupTarget: (folder) => {
      current = target(folder);
      return Promise.resolve(current);
    },
    clearBackupTarget: () => {
      current = undefined;
    },
    currentBackupTarget: () => current,
    currentFilesFolder: () => Promise.resolve(filesFolder(DATA_FOLDER, null)),
    chooseFilesFolder: (folder) => Promise.resolve(filesFolder(DATA_FOLDER, folder)),
    useDataFolderForFiles: () => Promise.resolve(filesFolder(DATA_FOLDER, null)),
    restore: () => Promise.reject(new Error("restore is dispatched by restore-command.ts")),
    currentMapFile: () => undefined,
    measureMapArea: () => Promise.resolve(size),
    downloadMapArea: (area) => Promise.resolve({ ...mapFile, area }),
    current: () => current,
    ...overrides,
  };
}

function parsed(args: readonly string[]): Command {
  const command = commandOf(args);
  if (command === undefined) throw new Error(`No command for ${args.join(" ")}`);
  return command;
}

describe("commandOf", () => {
  it.each([
    [[]],
    [["unknown"]],
    [["setup-link", "extra"]],
    [["reset-admin"]],
    [["backup", "now"]],
    [["backup", "--pre-update", "extra"]],
    [["backup-target", "/mnt/usb", "extra"]],
    [["map-area", "--yes"]],
    [["map-area", "--detail", "full"]],
    [["map-area", "--world", "--detail", "full"]],
    [["map-area", "--country"]],
    [["map-area", "--country", "PL", "--box", "1,2,3,4"]],
    [["map-area", "--country", "PL", "--country", "DE"]],
    [["map-area", "--country", "Poland"]],
    [["map-area", "--country", "PL", "--detail", "zoom-14"]],
    [["map-area", "--box", "1,2,3"]],
    [["map-area", "--box", "1,2,,4"]],
    [["map-area", "--box", "20,52.4,21,52.1"]],
    [["map-area", "--world", "--world"]],
    [["map-area", "--all"]],
    [["files-folder", "/mnt/disk", "extra"]],
  ])("takes no command for %j", (args) => {
    expect(commandOf(args)).toBeUndefined();
  });
});

describe("backup", () => {
  it("prints the snapshot's folder and exits 0", async () => {
    await expect(runCommand(parsed(["backup"]), fakeCommands())).resolves.toEqual({
      exitCode: 0,
      stdout: snapshot.path,
    });
  });

  it.each([
    [["backup"], "manual"],
    [["backup", "--pre-update"], "pre-update"],
  ] as const)("%j takes a %s snapshot", async (args, kind) => {
    const kinds: string[] = [];
    const commands = fakeCommands({
      backup: (taken) => {
        kinds.push(taken);
        return Promise.resolve({ ...snapshot, kind: taken });
      },
    });

    await expect(runCommand(parsed(args), commands)).resolves.toMatchObject({ exitCode: 0 });
    expect(kinds).toEqual([kind]);
  });

  it("exits 1 when a backup is already running", async () => {
    const commands = fakeCommands({ backup: () => Promise.reject(new BackupBusyError()) });

    await expect(runCommand(parsed(["backup"]), commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "A backup is already running",
    });
  });

  it("exits 1 with the reason when the snapshot fails", async () => {
    const failure = new SnapshotFailedError({ cause: new Error("disk I/O error") });
    const commands = fakeCommands({ backup: () => Promise.reject(failure) });

    await expect(runCommand(parsed(["backup"]), commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "The snapshot failed: disk I/O error",
    });
  });

  it("rejects on an error that isn't a refusal", async () => {
    const commands = fakeCommands({
      backup: () => Promise.reject(new Error("database is closed")),
    });

    await expect(runCommand(parsed(["backup"]), commands)).rejects.toThrow("database is closed");
  });
});

describe("backup-target", () => {
  it("prints 'not set' while no target is set", async () => {
    await expect(runCommand(parsed(["backup-target"]), fakeCommands())).resolves.toEqual({
      exitCode: 0,
      stdout: "not set",
    });
  });

  it("sets the folder and prints it, then prints it alone", async () => {
    const commands = fakeCommands();

    await expect(runCommand(parsed(["backup-target", "/mnt/usb"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: "/mnt/usb",
    });
    await expect(runCommand(parsed(["backup-target"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: "/mnt/usb",
    });
  });

  it("clears the target with --clear", async () => {
    const commands = fakeCommands();
    await commands.setBackupTarget("/mnt/usb");

    await expect(runCommand(parsed(["backup-target", "--clear"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: "not set",
    });
    expect(commands.current()).toBeUndefined();
  });

  it("exits 1 with the reason for a folder it refuses", async () => {
    const refusal = new BackupTargetRefusedError("same-device", "/srv is on the data volume");
    const commands = fakeCommands({ setBackupTarget: () => Promise.reject(refusal) });

    await expect(runCommand(parsed(["backup-target", "/srv"]), commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "/srv is on the data volume",
    });
  });
});

/** The areas measured and downloaded, and the progress lines printed. */
function recording(overrides: Partial<ServerCommands> = {}): {
  readonly commands: ServerCommands;
  readonly measured: MapArea[];
  readonly downloaded: MapArea[];
} {
  const measured: MapArea[] = [];
  const downloaded: MapArea[] = [];
  const commands = fakeCommands({
    measureMapArea: (area) => {
      measured.push(area);
      return Promise.resolve(size);
    },
    downloadMapArea: (area, onProgress) => {
      downloaded.push(area);
      for (const done of [0, 100_000_000, 260_000_000, 512_300_000]) onProgress(done, size.bytes);
      return Promise.resolve({ ...mapFile, area });
    },
    ...overrides,
  });
  return { commands, measured, downloaded };
}

describe("map-area", () => {
  it("prints 'no map file' alone before the first download", async () => {
    await expect(runCommand(parsed(["map-area"]), fakeCommands())).resolves.toEqual({
      exitCode: 0,
      stdout: "no map file",
    });
  });

  it("prints the map file in use alone", async () => {
    const commands = fakeCommands({ currentMapFile: () => mapFile });

    await expect(runCommand(parsed(["map-area"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout:
        "country PL at zoom 12, with the world at zoom 0-8, build 2026-12-01, 512.3 MB, downloaded 2026-12-13T10:20:00.000Z",
    });
  });

  it("measures the area, prints its size and the free space, and downloads nothing without --yes", async () => {
    const { commands, measured, downloaded } = recording();

    await expect(
      runCommand(parsed(["map-area", "--country", "pl", "--world"]), commands),
    ).resolves.toEqual({
      exitCode: 0,
      stdout: [
        "Map area: country PL at zoom 12, with the world at zoom 0-8",
        "Build: 2026-12-01",
        "Size: 512.3 MB",
        "Free space: 20.10 GB, of which uploads keep 100.0 MB in reserve",
        "Run the command again with --yes to download it.",
      ].join("\n"),
    });
    expect(measured).toEqual([
      { region: { kind: "country", code: "PL", detail: "zoom-12" }, world: true },
    ]);
    expect(downloaded).toEqual([]);
  });

  it("says when the area would eat into the upload reserve", async () => {
    const { commands } = recording({
      measureMapArea: () => Promise.resolve({ ...size, freeBytes: 550_000_000 }),
    });

    const outcome = await runCommand(parsed(["map-area", "--country", "PL"]), commands);

    expect(outcome).toMatchObject({ exitCode: 0 });
    expect(outcome.exitCode === 0 ? outcome.stdout : "").toContain(
      "It would leave less free space than the upload reserve",
    );
  });

  it.each([
    [
      ["--box", "20.85,52.09,21.27,52.37"],
      { kind: "box", west: 20.85, south: 52.09, east: 21.27, north: 52.37, detail: "full" },
      false,
    ],
    [
      ["--box", "179,-18,-179,-16", "--detail", "zoom-12"],
      { kind: "box", west: 179, south: -18, east: -179, north: -16, detail: "zoom-12" },
      false,
    ],
    [
      ["--country", "DE", "--detail", "full", "--world"],
      { kind: "country", code: "DE", detail: "full" },
      true,
    ],
    [["--world"], null, true],
  ] as const)("reads %j as its area", async (flags, region, world) => {
    const { commands, measured } = recording();

    await runCommand(parsed(["map-area", ...flags]), commands);

    expect(measured).toEqual([{ region, world }]);
  });

  it("downloads with --yes, printing the size and the progress as it goes", async () => {
    const { commands, downloaded } = recording();
    const lines: string[] = [];

    const outcome = await runCommand(parsed(["map-area", "--country", "PL", "--yes"]), commands, {
      progress: (line) => lines.push(line),
    });

    expect(outcome).toEqual({
      exitCode: 0,
      stdout:
        "Map file installed: country PL at zoom 12, build 2026-12-01, 512.3 MB, downloaded 2026-12-13T10:20:00.000Z. The server serves it within a second.",
    });
    expect(downloaded).toEqual([
      { region: { kind: "country", code: "PL", detail: "zoom-12" }, world: false },
    ]);
    expect(lines).toEqual([
      "Map area: country PL at zoom 12",
      "Build: 2026-12-01",
      "Size: 512.3 MB",
      "Free space: 20.10 GB, of which uploads keep 100.0 MB in reserve",
      "Downloaded 0.0 MB of 512.3 MB (0%)",
      "Downloaded 100.0 MB of 512.3 MB (10%)",
      "Downloaded 260.0 MB of 512.3 MB (50%)",
      "Downloaded 512.3 MB of 512.3 MB (100%)",
    ]);
  });

  it.each([
    [new MapDownloadRunning(), "A map download is running already."],
    [new NotEnoughSpace(), "This map would leave less free space than the upload reserve."],
  ])("exits 1 when the download is refused: %s", async (refusal, message) => {
    const { commands } = recording({ downloadMapArea: () => Promise.reject(refusal) });

    await expect(
      runCommand(parsed(["map-area", "--country", "PL", "--yes"]), commands),
    ).resolves.toEqual({ exitCode: 1, stderr: message });
  });

  it("exits 1 for a country it has no boxes for", async () => {
    const { commands } = recording({
      measureMapArea: () =>
        Promise.reject(new InvalidMapArea("There is no country with the code XX.")),
    });

    await expect(runCommand(parsed(["map-area", "--country", "XX"]), commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "There is no country with the code XX.",
    });
  });
});

describe("files-folder", () => {
  it("prints the folder in use alone while no move is pending", async () => {
    await expect(runCommand(parsed(["files-folder"]), fakeCommands())).resolves.toEqual({
      exitCode: 0,
      stdout: DATA_FOLDER,
    });
  });

  it("prints the pending move on a second line, and whether the server can write it", async () => {
    const commands = fakeCommands({
      currentFilesFolder: () => Promise.resolve(filesFolder("/mnt/disk/files", DATA_FOLDER)),
    });
    await expect(runCommand(parsed(["files-folder"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: `/mnt/disk/files\nmoves to ${DATA_FOLDER} at the next start`,
    });

    const chosen = fakeCommands({
      chooseFilesFolder: (folder) => Promise.resolve(filesFolder(DATA_FOLDER, folder, true)),
    });
    await expect(runCommand(parsed(["files-folder", "/mnt/disk"]), chosen)).resolves.toEqual({
      exitCode: 0,
      stdout: `${DATA_FOLDER}\nmoves to /mnt/disk at the next start, once the server can write it`,
    });
  });

  it("chooses the folder given", async () => {
    const chosen: string[] = [];
    const commands = fakeCommands({
      chooseFilesFolder: (folder) => {
        chosen.push(folder);
        return Promise.resolve(filesFolder(DATA_FOLDER, folder));
      },
    });

    await expect(runCommand(parsed(["files-folder", "/mnt/disk"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: `${DATA_FOLDER}\nmoves to /mnt/disk at the next start`,
    });
    expect(chosen).toEqual(["/mnt/disk"]);
  });

  it("moves the files back to the data folder with --data-folder", async () => {
    let backToData = 0;
    const commands = fakeCommands({
      chooseFilesFolder: () => Promise.reject(new Error("--data-folder is no folder")),
      useDataFolderForFiles: () => {
        backToData += 1;
        return Promise.resolve(filesFolder("/mnt/disk", DATA_FOLDER));
      },
    });

    await expect(runCommand(parsed(["files-folder", "--data-folder"]), commands)).resolves.toEqual({
      exitCode: 0,
      stdout: `/mnt/disk\nmoves to ${DATA_FOLDER} at the next start`,
    });
    expect(backToData).toBe(1);
  });

  it("exits 1 with the reason for a folder it refuses", async () => {
    const refusal = new FilesFolderRefusedError("not-empty", "/srv holds other files");
    const commands = fakeCommands({ chooseFilesFolder: () => Promise.reject(refusal) });

    await expect(runCommand(parsed(["files-folder", "/srv"]), commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "/srv holds other files",
    });
  });
});
