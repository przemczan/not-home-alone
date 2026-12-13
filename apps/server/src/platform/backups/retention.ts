import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArchiveName, parseSnapshotName, type SnapshotKind } from "./layout.ts";

/**
 * How many snapshots and archives are kept (docs/installation/updates-and-backups.md#backups):
 * daily and manual snapshots share one pool, so backups by hand never keep more than a week's
 * worth on the data volume, each taking an older one's place; pre-update snapshots are kept apart,
 * for a rollback.
 */
export const KEPT_DAILY_AND_MANUAL = 7;
export const KEPT_PRE_UPDATE = 3;
export const KEPT_ARCHIVES = 7;

const POOLS: readonly { readonly kinds: readonly SnapshotKind[]; readonly keep: number }[] = [
  { kinds: ["daily", "manual"], keep: KEPT_DAILY_AND_MANUAL },
  { kinds: ["pre-update"], keep: KEPT_PRE_UPDATE },
];

/**
 * Removes the snapshots past each pool's count, oldest first, and answers their names. Names it
 * doesn't know, such as `pre-migration-…` files and incoming folders, are never touched.
 */
export async function pruneSnapshots(backupsFolder: string): Promise<readonly string[]> {
  const snapshots = (await readdir(backupsFolder)).flatMap((name) => {
    const parsed = parseSnapshotName(name);
    return parsed === undefined ? [] : [{ name, ...parsed }];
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
