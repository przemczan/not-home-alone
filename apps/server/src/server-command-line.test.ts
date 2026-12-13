import { describe, expect, it } from "vitest";
import {
  BackupBusyError,
  BackupTargetRefusedError,
  SnapshotFailedError,
  type BackupTarget,
  type Snapshot,
} from "./platform/backups/index.ts";
import { commandOf, runCommand, type Command } from "./server-command-line.ts";
import type { ServerCommands } from "./server-commands.ts";

const snapshot: Snapshot = {
  name: "manual-20261213T101500000Z",
  kind: "manual",
  takenAt: new Date("2026-12-13T10:15:00.000Z"),
  path: "/var/lib/nothomealone/backups/manual-20261213T101500000Z",
  bytes: 4096,
};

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
    restore: () => Promise.reject(new Error("restore is dispatched by restore-command.ts")),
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
