import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import { BackupTargetRefusedError, type BackupTarget, type TargetRefusal } from "./backup-types.ts";
import { BackupTargets, type TargetFs } from "./target.ts";

const DATA = "/var/lib/nothomealone";
const DATA_DEVICE = 10;
const USB = "/mnt/usb/backups";
const USB_DEVICE = 20;
const PHOTOS = "/mnt/photos/nothomealone";
const PHOTOS_DEVICE = 50;

function systemError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

/** A filesystem of folders on devices, links and probe failures, set by each test. */
class FakeTargetFs implements TargetFs {
  readonly entries = new Map<string, { device: number; isDirectory: boolean }>([
    [DATA, { device: DATA_DEVICE, isDirectory: true }],
    [USB, { device: USB_DEVICE, isDirectory: true }],
    [PHOTOS, { device: PHOTOS_DEVICE, isDirectory: true }],
  ]);
  readonly links = new Map<string, string>();
  probeError: Error | undefined;
  free = 1_000_000;

  async stat(path: string): Promise<{ device: number; isDirectory: boolean }> {
    const entry = this.entries.get(path);
    if (entry === undefined) throw systemError("ENOENT");
    return entry;
  }

  async realpath(path: string): Promise<string> {
    return this.links.get(path) ?? path;
  }

  async freeBytes(path: string): Promise<number> {
    await this.stat(path);
    return this.free;
  }

  async probeWrite(folder: string): Promise<void> {
    await this.stat(folder);
    if (this.probeError !== undefined) throw this.probeError;
  }

  createPrivateFile(): never {
    throw new Error("not used");
  }

  rename(): never {
    throw new Error("not used");
  }

  syncFolder(): never {
    throw new Error("not used");
  }

  remove(): never {
    throw new Error("not used");
  }
}

function backupTargets(): {
  targets: BackupTargets;
  fs: FakeTargetFs;
  clock: FakeClock;
  /** The files folders, in use and wanted; the data folder alone at first. */
  filesFolders: string[];
  reopen: () => BackupTargets;
} {
  const database = migratedDatabase();
  const fs = new FakeTargetFs();
  const clock = new FakeClock("2026-12-12T10:00:00.000Z");
  const filesFolders = [DATA];
  const open = (): BackupTargets =>
    new BackupTargets({
      db: database.db,
      dataFolder: DATA,
      filesFolders: () => filesFolders,
      clock,
      fs,
    });
  return { targets: open(), fs, clock, filesFolders, reopen: open };
}

async function expectRefusal(promise: Promise<unknown>, refusal: TargetRefusal): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(BackupTargetRefusedError);
  await expect(promise).rejects.toMatchObject({ refusal });
}

describe("BackupTargets.set", () => {
  it("stores the folder, normalised, with its device and the time, read back by another instance", async () => {
    const { targets, reopen } = backupTargets();

    const target = await targets.set("/mnt/usb//backups/");

    const expected = {
      folder: USB,
      device: USB_DEVICE,
      changedAt: new Date("2026-12-12T10:00:00.000Z"),
    };
    expect(target).toEqual(expected);
    expect(reopen().current()).toEqual(expected);
  });

  it("replaces the folder set before, and clear forgets it", async () => {
    const { targets, fs, clock } = backupTargets();
    fs.entries.set("/mnt/nas", { device: 30, isDirectory: true });
    await targets.set(USB);
    clock.advance({ minutes: 5 });

    await targets.set("/mnt/nas");
    expect(targets.current()).toEqual({
      folder: "/mnt/nas",
      device: 30,
      changedAt: new Date("2026-12-12T10:05:00.000Z"),
    });

    targets.clear();
    expect(targets.current()).toBeUndefined();
  });

  it("is not set at first", () => {
    expect(backupTargets().targets.current()).toBeUndefined();
  });

  it("refuses a relative path", async () => {
    const { targets } = backupTargets();
    await expectRefusal(targets.set("mnt/usb"), "not-absolute");
    expect(targets.current()).toBeUndefined();
  });

  it("refuses a missing folder", async () => {
    const { targets } = backupTargets();
    await expectRefusal(targets.set("/mnt/nothing"), "missing");
  });

  it("refuses a file", async () => {
    const { targets, fs } = backupTargets();
    fs.entries.set("/mnt/usb/file", { device: USB_DEVICE, isDirectory: false });
    await expectRefusal(targets.set("/mnt/usb/file"), "not-a-folder");
  });

  it("refuses a folder inside the data folder, even through a link", async () => {
    const { targets, fs } = backupTargets();
    fs.entries.set(`${DATA}/backups`, { device: 40, isDirectory: true });
    fs.entries.set("/mnt/link", { device: 40, isDirectory: true });
    fs.links.set("/mnt/link", `${DATA}/backups`);

    await expectRefusal(targets.set(`${DATA}/backups`), "inside-data-folder");
    await expectRefusal(targets.set("/mnt/link"), "inside-data-folder");
  });

  it("refuses a folder holding the data folder", async () => {
    const { targets, fs } = backupTargets();
    fs.entries.set("/var/lib", { device: 40, isDirectory: true });
    await expectRefusal(targets.set("/var/lib"), "inside-data-folder");
  });

  it("takes a folder whose name only starts like the data folder's", async () => {
    const { targets, fs } = backupTargets();
    fs.entries.set(`${DATA}-copies`, { device: 40, isDirectory: true });
    await expect(targets.set(`${DATA}-copies`)).resolves.toMatchObject({ device: 40 });
  });

  it("refuses a folder on the data folder's disk", async () => {
    const { targets, fs } = backupTargets();
    fs.entries.set("/home/admin", { device: DATA_DEVICE, isDirectory: true });
    await expectRefusal(targets.set("/home/admin"), "same-device");
  });

  it("refuses a folder on the disk of the files folder in use or wanted", async () => {
    const { targets, fs, filesFolders } = backupTargets();
    fs.entries.set("/mnt/photos/archives", { device: PHOTOS_DEVICE, isDirectory: true });
    filesFolders.splice(0, 1, PHOTOS);
    await expectRefusal(targets.set("/mnt/photos/archives"), "files-folder-device");

    filesFolders.splice(0, 1, DATA, PHOTOS);
    await expectRefusal(targets.set("/mnt/photos/archives"), "files-folder-device");
    expect(targets.current()).toBeUndefined();
  });

  it("refuses a folder inside a files folder or holding one, even through a link", async () => {
    const { targets, fs, filesFolders } = backupTargets();
    filesFolders.push(PHOTOS);
    fs.entries.set(`${PHOTOS}/archives`, { device: 60, isDirectory: true });
    fs.entries.set("/mnt/photos", { device: 60, isDirectory: true });
    fs.entries.set("/mnt/link", { device: 60, isDirectory: true });
    fs.links.set("/mnt/link", `${PHOTOS}/archives`);

    await expectRefusal(targets.set(`${PHOTOS}/archives`), "inside-files-folder");
    await expectRefusal(targets.set("/mnt/photos"), "inside-files-folder");
    await expectRefusal(targets.set("/mnt/link"), "inside-files-folder");
  });

  it("refuses a folder holding a wanted files folder that doesn't exist yet", async () => {
    const { targets, filesFolders } = backupTargets();
    filesFolders.push(`${USB}/files`);

    await expectRefusal(targets.set(USB), "inside-files-folder");
  });

  it("takes a folder off every files folder's disk", async () => {
    const { targets, filesFolders } = backupTargets();
    filesFolders.splice(0, 1, PHOTOS);

    await expect(targets.set(USB)).resolves.toMatchObject({ device: USB_DEVICE });
  });

  it("refuses a folder it can't write in", async () => {
    const { targets, fs } = backupTargets();
    fs.probeError = systemError("EACCES");
    await expectRefusal(targets.set(USB), "not-writable");
    expect(targets.current()).toBeUndefined();
  });
});

async function setUp(): Promise<ReturnType<typeof backupTargets> & { target: BackupTarget }> {
  const context = backupTargets();
  return { ...context, target: await context.targets.set(USB) };
}

describe("BackupTargets.check", () => {
  it("finds nothing wrong with a mounted, writable folder with room", async () => {
    const { targets, target } = await setUp();
    await expect(targets.check(target, 1_000_000)).resolves.toBeUndefined();
  });

  it("answers target-missing when the folder is gone", async () => {
    const { targets, target, fs } = await setUp();
    fs.entries.delete(USB);
    await expect(targets.check(target, 1)).resolves.toBe("target-missing");
  });

  it("answers not-mounted when the folder's device changed or is the data folder's", async () => {
    const { targets, target, fs } = await setUp();
    fs.entries.set(USB, { device: 99, isDirectory: true });
    await expect(targets.check(target, 1)).resolves.toBe("not-mounted");

    fs.entries.set(USB, { device: DATA_DEVICE, isDirectory: true });
    await expect(targets.check({ ...target, device: DATA_DEVICE }, 1)).resolves.toBe("not-mounted");
  });

  it("answers not-mounted when a files folder is now on the target's disk", async () => {
    const { targets, target, fs, filesFolders } = await setUp();
    fs.entries.set("/mnt/usb/files", { device: USB_DEVICE, isDirectory: true });
    filesFolders.push("/mnt/usb/files");

    await expect(targets.check(target, 1)).resolves.toBe("not-mounted");
  });

  it.each(["EACCES", "EPERM", "EROFS"])(
    "answers not-writable when the probe fails with %s",
    async (code) => {
      const { targets, target, fs } = await setUp();
      fs.probeError = systemError(code);
      await expect(targets.check(target, 1)).resolves.toBe("not-writable");
    },
  );

  it("answers out-of-space when the free bytes are fewer than needed", async () => {
    const { targets, target } = await setUp();
    await expect(targets.check(target, 1_000_001)).resolves.toBe("out-of-space");
  });

  it("rejects with an error that is not the target's fault", async () => {
    const { targets, target, fs } = await setUp();
    fs.probeError = systemError("EIO");
    await expect(targets.check(target, 1)).rejects.toThrow("EIO");
  });
});

describe("BackupTargets.freeBytes", () => {
  it("answers the target's free bytes", async () => {
    const { targets, fs } = backupTargets();
    await targets.set(USB);
    fs.free = 12_345;
    await expect(targets.freeBytes()).resolves.toBe(12_345);
  });

  it("answers undefined when not set, missing or not mounted", async () => {
    const { targets, fs } = backupTargets();
    await expect(targets.freeBytes()).resolves.toBeUndefined();

    await targets.set(USB);
    fs.entries.set(USB, { device: DATA_DEVICE, isDirectory: true });
    await expect(targets.freeBytes()).resolves.toBeUndefined();

    fs.entries.delete(USB);
    await expect(targets.freeBytes()).resolves.toBeUndefined();
  });
});
