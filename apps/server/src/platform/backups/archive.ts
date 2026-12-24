import { readdir, stat } from "node:fs/promises";
import { join, relative, sep, isAbsolute } from "node:path";
import type { BackupRetention } from "@nothomealone/contracts";
import type { Logger } from "../logger.ts";
import {
  ArchiveFailedError,
  type Archive,
  type BackupTarget,
  type Snapshot,
} from "./backup-types.ts";
import {
  ARCHIVE_FORMAT,
  ARCHIVE_MANIFEST,
  ARCHIVE_SECRET_KEY,
  archiveName,
  parseArchiveName,
  PARTIAL_SUFFIX,
  SNAPSHOT_DATABASE,
  SNAPSHOT_FILES,
  snapshotDatabasePath,
  snapshotFilesPath,
  type ArchiveManifest,
} from "./layout.ts";
import { pruneArchives } from "./retention.ts";
import {
  codeOf,
  nodeTargetFs,
  targetProblemOf,
  type BackupTargets,
  type TargetFs,
} from "./target.ts";
import { TAR_BLOCK, TarWriter } from "./tar-writer.ts";

/** Room asked for beyond the snapshot's bytes and the headers, so a nearly full disk is refused up front. */
const ARCHIVE_MARGIN_BYTES = 1024 * 1024;

export interface ArchiveDependencies {
  readonly targets: Pick<BackupTargets, "check">;
  /** `secret.key`'s bytes, written into every archive (docs/installation/decisions/0008-secret-key-in-archives.md). */
  readonly secretKey: Uint8Array;
  /** The server's release, written in `backup.json`. */
  readonly release: string;
  /** Read as the older ones are pruned, so the last change applies. */
  readonly retention: () => BackupRetention;
  readonly fs?: TargetFs;
  /** The entries' owner; the process's by default, the service user. */
  readonly owner?: { readonly uid: number; readonly gid: number };
  readonly logger: Logger;
}

/**
 * Writes the snapshot to the target as `nothomealone-<snapshot ts>.tar`, then prunes the archives
 * past the count kept (docs/installation/updates-and-backups.md#backups). It is written as
 * `<name>.partial` and renamed once whole and synced, so a half-written archive never carries an
 * archive's name; on failure the partial file is removed. Throws {@link ArchiveFailedError}, with
 * the target's problem when the target is at fault, and `skipped` when the check found it before
 * anything was written. Older archives that can't be pruned are only logged.
 */
export async function writeArchive(
  dependencies: ArchiveDependencies,
  target: BackupTarget,
  snapshot: Snapshot,
): Promise<Archive> {
  const fs = dependencies.fs ?? nodeTargetFs;
  const name = archiveName(snapshot.takenAt);
  const path = join(target.folder, name);
  const partial = `${path}${PARTIAL_SUFFIX}`;

  let fileIds: string[];
  let problem: Awaited<ReturnType<BackupTargets["check"]>>;
  try {
    fileIds = (await readdir(snapshotFilesPath(snapshot.path))).toSorted();
    problem = await dependencies.targets.check(target, estimatedBytes(snapshot, fileIds.length));
  } catch (error) {
    throw new ArchiveFailedError(`The archive ${name} couldn't be started`, undefined, {
      cause: error,
    });
  }
  if (problem !== undefined) {
    throw new ArchiveFailedError(`The archive ${name} can't be written: ${problem}`, problem, {
      skipped: true,
    });
  }

  let writer: TarWriter | undefined;
  let bytes = 0;
  try {
    // A partial file of this snapshot is a dead run's: runs take the backup lock one at a time.
    await fs.remove(partial);
    writer = new TarWriter(await fs.createPrivateFile(partial), {
      ...(dependencies.owner ?? processOwner()),
      mtime: snapshot.takenAt,
    });
    const manifest: ArchiveManifest = {
      format: ARCHIVE_FORMAT,
      release: dependencies.release,
      takenAt: snapshot.takenAt.toISOString(),
      kind: snapshot.kind,
    };
    await writer.addBytes(
      ARCHIVE_MANIFEST,
      new TextEncoder().encode(`${JSON.stringify(manifest)}\n`),
    );
    await writer.addFile(SNAPSHOT_DATABASE, snapshotDatabasePath(snapshot.path));
    for (const id of fileIds) {
      await writer.addFile(`${SNAPSHOT_FILES}/${id}`, join(snapshotFilesPath(snapshot.path), id));
    }
    await writer.addBytes(ARCHIVE_SECRET_KEY, dependencies.secretKey);
    await writer.finish();
    bytes = writer.bytesWritten;
    await fs.rename(partial, path);
    await fs.syncFolder(target.folder);
  } catch (error) {
    await writer?.abort();
    await fs.remove(partial).catch(() => undefined);
    throw new ArchiveFailedError(
      `The archive ${name} couldn't be written`,
      await problemOf(fs, target, error),
      { cause: error },
    );
  }

  try {
    const removed = await pruneArchives(target.folder, dependencies.retention().archives);
    if (removed.length > 0) dependencies.logger.info({ removed }, "Removed older archives");
  } catch (error) {
    // The archive is whole, as a snapshot is when its pruning fails; the next run prunes again.
    dependencies.logger.warn({ err: error, archive: name }, "Older archives could not be removed");
  }
  return { name, takenAt: snapshot.takenAt, path, bytes };
}

/** The archives in a folder, newest first; partial archives and other files are left out. */
export async function listArchives(folder: string): Promise<readonly Archive[]> {
  const archives: Archive[] = [];
  for (const name of await readdir(folder)) {
    const takenAt = parseArchiveName(name);
    if (takenAt === undefined) continue;
    const path = join(folder, name);
    try {
      const stats = await stat(path);
      if (stats.isFile()) archives.push({ name, takenAt, path, bytes: stats.size });
    } catch (error) {
      // Pruned by a run meanwhile.
      if (codeOf(error) !== "ENOENT") throw error;
    }
  }
  return archives.toSorted((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
}

/** The snapshot's bytes, a header and the most padding per entry, the end blocks and a margin. */
function estimatedBytes(snapshot: Snapshot, fileCount: number): number {
  const entries = fileCount + 3;
  return snapshot.bytes + entries * 2 * TAR_BLOCK + 2 * TAR_BLOCK + ARCHIVE_MARGIN_BYTES;
}

/**
 * The target's fault behind a failed write. A missing or unreadable snapshot file is not the
 * target's, so an error naming a path outside the target has none; a missing path counts only
 * when the target folder itself is gone.
 */
async function problemOf(
  fs: TargetFs,
  target: BackupTarget,
  error: unknown,
): Promise<ReturnType<typeof targetProblemOf>> {
  const problem = targetProblemOf(error);
  if (problem === undefined) return undefined;
  const path = pathOf(error);
  if (path !== undefined && !isInside(target.folder, path)) return undefined;
  if (problem === "target-missing") {
    const exists = await fs.stat(target.folder).then(
      (stats) => stats.isDirectory,
      () => false,
    );
    return exists ? undefined : "target-missing";
  }
  return problem;
}

function pathOf(error: unknown): string | undefined {
  return error instanceof Error && "path" in error && typeof error.path === "string"
    ? error.path
    : undefined;
}

function isInside(folder: string, path: string): boolean {
  const between = relative(folder, path);
  return between !== ".." && !between.startsWith(`..${sep}`) && !isAbsolute(between);
}

function processOwner(): { uid: number; gid: number } {
  return { uid: process.getuid?.() ?? 0, gid: process.getgid?.() ?? 0 };
}
