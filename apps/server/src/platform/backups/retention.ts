import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import type { BackupRetention } from "@nothomealone/contracts";
import { parseArchiveName, parseSnapshotName, type SnapshotKind } from "./layout.ts";

/**
 * The pools snapshots are kept in (docs/installation/updates-and-backups.md#backups): daily and
 * manual snapshots share one, so a backup by hand takes an older one's place rather than more of
 * the data volume; pre-update snapshots are kept apart, for a rollback, and pre-restore ones too,
 * so the snapshot a restore keeps never prunes the one being restored (a `pre-restore` one being
 * restored is kept by name, see {@link pruneSnapshots}).
 */
const POOLS: readonly {
  readonly kinds: readonly SnapshotKind[];
  readonly count: Exclude<keyof BackupRetention, "archives">;
}[] = [
  { kinds: ["daily", "manual"], count: "dailyAndManual" },
  { kinds: ["pre-update"], count: "preUpdate" },
  { kinds: ["pre-restore"], count: "preRestore" },
];

/**
 * Removes the snapshots past each pool's count, oldest first, and answers their names. Names it
 * doesn't know, such as `pre-migration-…` files and incoming folders, are never touched, nor
 * those in `spared`, which count in no pool: the snapshot a restore is restoring, which the
 * `pre-restore` snapshot it keeps would otherwise prune when it is the oldest of its pool.
 */
export async function pruneSnapshots(
  backupsFolder: string,
  retention: BackupRetention,
  spared: readonly string[] = [],
): Promise<readonly string[]> {
  const snapshots = (await readdir(backupsFolder)).flatMap((name) => {
    const parsed = parseSnapshotName(name);
    return parsed === undefined || spared.includes(name) ? [] : [{ name, ...parsed }];
  });
  const removed = POOLS.flatMap(({ kinds, count }) =>
    newestFirst(snapshots.filter((snapshot) => kinds.includes(snapshot.kind)))
      .slice(retention[count])
      .map((snapshot) => snapshot.name),
  );
  for (const name of removed) {
    await rm(join(backupsFolder, name), { recursive: true, force: true });
  }
  return removed;
}

/**
 * Removes the archives past the newest `keep`, oldest first, and answers their names. The target
 * is the admin's folder: anything not named as an archive stays.
 */
export async function pruneArchives(
  targetFolder: string,
  keep: number,
): Promise<readonly string[]> {
  const archives = (await readdir(targetFolder)).flatMap((name) => {
    const takenAt = parseArchiveName(name);
    return takenAt === undefined ? [] : [{ name, takenAt }];
  });
  const removed = newestFirst(archives)
    .slice(keep)
    .map((archive) => archive.name);
  for (const name of removed) await rm(join(targetFolder, name), { force: true });
  return removed;
}

function newestFirst<T extends { readonly takenAt: Date }>(items: readonly T[]): T[] {
  return items.toSorted((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
}
