import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DataInUseError, takeInstanceLock } from "./instance-lock.ts";
import { dataPaths, type DataPaths } from "./paths.ts";

let dataDir: string;
let paths: DataPaths;

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "nothomealone-instance-lock-"));
  paths = dataPaths(dataDir);
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
});

describe("the data volume's lock", () => {
  it("refuses a second holder while it is held", () => {
    const lock = takeInstanceLock(paths);
    try {
      expect(() => takeInstanceLock(paths)).toThrow(DataInUseError);
      expect(() => takeInstanceLock(paths)).toThrow(
        `Another NotHomeAlone server or a restore is using ${dataDir}`,
      );
    } finally {
      lock.release();
    }
  });

  it("can be taken again once released, and a second release does nothing", () => {
    const first = takeInstanceLock(paths);
    first.release();
    first.release();
    expect(() => takeInstanceLock(paths).release()).not.toThrow();
  });

  it("is a file readable by the owner alone", async () => {
    const lock = takeInstanceLock(paths);
    lock.release();
    expect((await stat(paths.lock)).mode & 0o777).toBe(0o600);
  });
});
