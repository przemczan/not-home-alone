import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { archiveName, incomingSnapshotName, snapshotName, type SnapshotKind } from "./layout.ts";
import { DEFAULT_BACKUP_RETENTION } from "./backup-retention-store.ts";
import { pruneArchives, pruneSnapshots } from "./retention.ts";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "nothomealone-retention-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** The day `day` of December 2026, at 03:00 UTC. */
function onDay(day: number): Date {
  return new Date(Date.UTC(2026, 11, day, 3));
}

async function makeSnapshot(kind: SnapshotKind, day: number): Promise<string> {
  const name = snapshotName(kind, onDay(day));
  await mkdir(join(folder, name, "files"), { recursive: true });
  await writeFile(join(folder, name, "nothomealone.sqlite"), "copy");
  return name;
}

describe("pruning snapshots", () => {
  it("keeps the newest 7 of daily and manual snapshots together", async () => {
    const names: string[] = [];
    for (let day = 1; day <= 9; day++) {
      names.push(await makeSnapshot(day % 3 === 0 ? "manual" : "daily", day));
    }

    const removed = await pruneSnapshots(folder, DEFAULT_BACKUP_RETENTION);

    expect(removed.toSorted()).toEqual(names.slice(0, 2).toSorted());
    expect((await readdir(folder)).toSorted()).toEqual(names.slice(2).toSorted());
  });

  it("keeps the newest 3 pre-update snapshots apart from the daily ones", async () => {
    const preUpdate: string[] = [];
    for (let day = 1; day <= 4; day++) preUpdate.push(await makeSnapshot("pre-update", day));
    const daily = await makeSnapshot("daily", 1);

    const removed = await pruneSnapshots(folder, DEFAULT_BACKUP_RETENTION);

    expect(removed).toEqual([preUpdate[0]]);
    expect((await readdir(folder)).toSorted()).toEqual([...preUpdate.slice(1), daily].toSorted());
  });

  it("keeps the newest 3 pre-restore snapshots apart from the other pools", async () => {
    const preRestore: string[] = [];
    for (let day = 1; day <= 4; day++) preRestore.push(await makeSnapshot("pre-restore", day));
    const others: string[] = [];
    for (let day = 1; day <= 7; day++) others.push(await makeSnapshot("daily", day));
    for (let day = 1; day <= 3; day++) others.push(await makeSnapshot("pre-update", day));

    const removed = await pruneSnapshots(folder, DEFAULT_BACKUP_RETENTION);

    expect(removed).toEqual([preRestore[0]]);
    expect((await readdir(folder)).toSorted()).toEqual(
      [...preRestore.slice(1), ...others].toSorted(),
    );
  });

  it("keeps each pool's own count", async () => {
    for (let day = 1; day <= 3; day++) {
      await makeSnapshot("daily", day);
      await makeSnapshot("pre-update", day);
      await makeSnapshot("pre-restore", day);
    }

    await pruneSnapshots(folder, { dailyAndManual: 1, preUpdate: 2, preRestore: 3, archives: 1 });

    expect((await readdir(folder)).toSorted()).toEqual(
      [
        snapshotName("daily", onDay(3)),
        ...[2, 3].map((day) => snapshotName("pre-update", onDay(day))),
        ...[1, 2, 3].map((day) => snapshotName("pre-restore", onDay(day))),
      ].toSorted(),
    );
  });

  it("leaves a snapshot it is told to keep, counting it in no pool", async () => {
    const preRestore: string[] = [];
    for (let day = 1; day <= 4; day++) preRestore.push(await makeSnapshot("pre-restore", day));

    const removed = await pruneSnapshots(folder, DEFAULT_BACKUP_RETENTION, [preRestore[0] ?? ""]);

    expect(removed).toEqual([]);
    expect((await readdir(folder)).toSorted()).toEqual(preRestore.toSorted());
  });

  it("never touches pre-migration copies, incoming folders or foreign names", async () => {
    for (let day = 1; day <= 9; day++) await makeSnapshot("daily", day);
    const others = [
      "pre-migration-20261201T030000000Z.sqlite",
      incomingSnapshotName(snapshotName("daily", onDay(1))),
      "notes.txt",
    ];
    await writeFile(join(folder, others[0] ?? ""), "copy");
    await mkdir(join(folder, others[1] ?? ""));
    await writeFile(join(folder, others[2] ?? ""), "mine");

    const removed = await pruneSnapshots(folder, DEFAULT_BACKUP_RETENTION);

    expect(removed).toHaveLength(2);
    expect(await readdir(folder)).toEqual(expect.arrayContaining(others));
  });
});

describe("pruning archives", () => {
  it("keeps the newest 7 archives and leaves partial archives and other files", async () => {
    const archives: string[] = [];
    for (let day = 1; day <= 9; day++) {
      archives.push(archiveName(onDay(day)));
      await writeFile(join(folder, archiveName(onDay(day))), "tar");
    }
    const others = [`${archiveName(onDay(10))}.partial`, "photos", "nothomealone.tar"];
    await writeFile(join(folder, others[0] ?? ""), "half");
    await mkdir(join(folder, others[1] ?? ""));
    await writeFile(join(folder, others[2] ?? ""), "mine");

    const removed = await pruneArchives(folder, 7);

    expect(removed.toSorted()).toEqual(archives.slice(0, 2).toSorted());
    expect((await readdir(folder)).toSorted()).toEqual(
      [...archives.slice(2), ...others].toSorted(),
    );
  });
});
