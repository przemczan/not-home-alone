import { GIB } from "@nothomealone/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { NotificationRequest } from "../notifications/notification-recipients.ts";
import { FileSettings } from "./file-settings.ts";
import type { FreeSpace } from "./free-space.ts";
import { FreeSpaceWatch } from "./free-space-watch.ts";

// The default reserve is 2 GB: the lines are at 4 GB and 2 GB, re-armed 0.1 GB above each.

class FakeFreeSpace implements FreeSpace {
  bytes = 10 * GIB;
  unreadable = false;

  availableBytes(): Promise<number> {
    if (this.unreadable) return Promise.reject(new Error("statfs failed"));
    return Promise.resolve(this.bytes);
  }
}

let database: Database;
let familyId: string;
let freeSpace: FakeFreeSpace;
let fileSettings: FileSettings;
let clock: FakeClock;
let delivered: NotificationRequest[];

beforeEach(() => {
  database = migratedDatabase();
  familyId = ensureInstanceFamily(database.db);
  freeSpace = new FakeFreeSpace();
  clock = new FakeClock();
  fileSettings = new FileSettings({ db: database.db, familyId, clock });
  delivered = [];
});

afterEach(() => {
  database.sqlite.close();
  vi.restoreAllMocks();
});

function newWatch(): FreeSpaceWatch {
  return new FreeSpaceWatch({
    db: database.db,
    familyId,
    freeSpace,
    fileSettings,
    delivery: {
      deliver: (request) => {
        delivered.push(request);
        return Promise.resolve();
      },
    },
    clock,
    logger: silentLogger,
  });
}

/** Sets the free space and checks, as an hour's chore does. */
async function checkAt(watch: FreeSpaceWatch, gigabytes: number): Promise<void> {
  freeSpace.bytes = gigabytes * GIB;
  clock.advance({ minutes: 60 });
  await watch.check();
}

const contexts = (): unknown[] => delivered.map((request) => request.params?.["context"]);

describe("FreeSpaceWatch", () => {
  it("sends nothing above both lines", async () => {
    const watch = newWatch();

    await checkAt(watch, 10);
    await checkAt(watch, 4);

    expect(delivered).toEqual([]);
  });

  it("alerts the admins once on crossing twice the reserve, and stays quiet each hour after", async () => {
    const watch = newWatch();

    await checkAt(watch, 3.94);
    await checkAt(watch, 3.5);
    await checkAt(watch, 3);

    expect(delivered).toEqual([
      {
        type: "free-space-low",
        recipients: { kind: "admins" },
        params: { context: "twiceReserve", free: 3.9, reserve: 2 },
        link: "/settings/files",
      },
    ]);
  });

  it("alerts again, as the reserve's variant, on crossing the reserve", async () => {
    const watch = newWatch();

    await checkAt(watch, 3);
    await checkAt(watch, 1.5);
    await checkAt(watch, 1);

    expect(contexts()).toEqual(["twiceReserve", "reserve"]);
    expect(delivered[1]?.params).toEqual({ context: "reserve", free: 1.5, reserve: 2 });
  });

  it("sends one reserve alert for a single drop under both lines", async () => {
    const watch = newWatch();

    await checkAt(watch, 1);
    await checkAt(watch, 3);

    expect(contexts()).toEqual(["reserve"]);
  });

  it("re-arms a line only once free space is past it by 5% of the reserve", async () => {
    const watch = newWatch();

    await checkAt(watch, 3.9);
    await checkAt(watch, 4.05);
    await checkAt(watch, 3.9);
    expect(contexts()).toEqual(["twiceReserve"]);

    await checkAt(watch, 4.15);
    await checkAt(watch, 3.9);
    expect(contexts()).toEqual(["twiceReserve", "twiceReserve"]);
  });

  it("re-arms the reserve's line on its own, leaving twice the reserve fired", async () => {
    const watch = newWatch();

    await checkAt(watch, 1);
    await checkAt(watch, 2.15);
    await checkAt(watch, 1.9);
    await checkAt(watch, 3.9);

    expect(contexts()).toEqual(["reserve", "reserve"]);
  });

  it("moves the lines when the reserve changes", async () => {
    const watch = newWatch();

    await checkAt(watch, 5);
    expect(delivered).toEqual([]);

    fileSettings.change({ freeSpaceReserveBytes: 3 * GIB }, "admin");
    await checkAt(watch, 5);

    expect(delivered).toEqual([
      expect.objectContaining({ params: { context: "twiceReserve", free: 5, reserve: 3 } }),
    ]);
  });

  it("logs an unreadable volume and changes nothing", async () => {
    const error = vi.spyOn(silentLogger, "error");
    const watch = newWatch();
    freeSpace.unreadable = true;

    await watch.check();

    expect(delivered).toEqual([]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(database.sqlite.prepare("SELECT * FROM free_space_alerts").all()).toEqual([]);
  });

  it("keeps which lines fired across a restart", async () => {
    await checkAt(newWatch(), 3);

    await checkAt(newWatch(), 3);
    await checkAt(newWatch(), 1);
    await checkAt(newWatch(), 1);

    expect(contexts()).toEqual(["twiceReserve", "reserve"]);
  });

  it("alerts once when two checks run at the same time", async () => {
    const watch = newWatch();
    freeSpace.bytes = 3 * GIB;

    await Promise.all([watch.check(), watch.check()]);

    expect(contexts()).toEqual(["twiceReserve"]);
  });

  it("logs a delivery that fails and keeps the line fired", async () => {
    const error = vi.spyOn(silentLogger, "error");
    const watch = new FreeSpaceWatch({
      db: database.db,
      familyId,
      freeSpace,
      fileSettings,
      delivery: { deliver: () => Promise.reject(new Error("no channel")) },
      clock,
      logger: silentLogger,
    });

    await checkAt(watch, 3);
    await checkAt(newWatch(), 3);

    expect(error).toHaveBeenCalledTimes(1);
    expect(delivered).toEqual([]);
  });
});
