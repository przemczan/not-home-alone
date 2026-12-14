import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArchiveName, parseSnapshotName, type SnapshotKind } from "./layout.ts";

/**
 * How many snapshots and archives are kept (docs/installation/updates-and-backups.md#backups):
 * daily and manual snapshots share one pool, so backups by hand never keep more than a week's
 * worth on the data volume, each taking an older one's place; pre-update snapshots are kept apart,
 * for a rollback, and pre-restore ones too, so the snapshot a restore keeps never prunes the one
 * being restored (a `pre-restore` one being restored is kept by name, see {@link pruneSnapshots}).
 */
export const KEPT_DAILY_AND_MANUAL = 7;
export const KEPT_PRE_UPDATE = 3;
export const KEPT_PRE_RESTORE = 3;
export const KEPT_ARCHIVES = 7;

const POOLS: readonly { readonly kinds: readonly SnapshotKind[]; readonly keep: number }[] = [
  { kinds: ["daily", "manual"], keep: KEPT_DAILY_AND_MANUAL },
  { kinds: ["pre-update"], keep: KEPT_PRE_UPDATE },
  { kinds: ["pre-restore"], keep: KEPT_PRE_RESTORE },
];

/**
 * Removes the snapshots past each pool's count, oldest first, and answers their names. Names it
 * doesn't know, such as `pre-migration-…` files and incoming folders, are never touched, nor
 * those in `spared`, which count in no pool: the snapshot a restore is restoring, which the
 * `pre-restore` snapshot it keeps would otherwise prune when it is the oldest of its pool.
 */
export async function pruneSnapshots(
  backupsFolder: string,
  spared: readonly string[] = [],
): Promise<readonly string[]> {
  const snapshots = (await readdir(backupsFolder)).flatMap((name) => {
    const parsed = parseSnapshotName(name);
    return parsed === undefined || spared.includes(name) ? [] : [{ name, ...parsed }];
  });
  const removed = POOLS.flatMap(({ kinds, keep }) =>
    newestFirst(snapshots.filter((snapshot) => kinds.includes(snapshot.kind)))
      .slice(keep)
      .map((snapshot) => snapshot.name),
  );
  for (const name of removed) {
    await rm(join(backupsFolder, name), { recursive: true, force: true });
  }
  return removed;
}

/**
 * Removes the archives past {@link KEPT_ARCHIVES}, oldest first, and answers their names. The
 * target is the admin's folder: anything not named as an archive stays.
 */
export async function pruneArchives(targetFolder: string): Promise<readonly string[]> {
  const archives = (await readdir(targetFolder)).flatMap((name) => {
    const takenAt = parseArchiveName(name);
    return takenAt === undefined ? [] : [{ name, takenAt }];
  });
  const removed = newestFirst(archives)
    .slice(KEPT_ARCHIVES)
    .map((archive) => archive.name);
  for (const name of removed) await rm(join(targetFolder, name), { force: true });
  return removed;
}

function newestFirst<T extends { readonly takenAt: Date }>(items: readonly T[]): T[] {
  return items.toSorted((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
}
