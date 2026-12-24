import {
  backupsRoutes,
  problemTypes,
  type BackupStatus as BackupStatusAnswer,
  type InstallMethod,
} from "@nothomealone/contracts";
import type { AuditLog } from "../audit/audit-log.ts";
import { recordSettingsChange } from "../audit/settings-changes.ts";
import { HttpProblem } from "../http/problems.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { FileSettings } from "../storage/file-settings.ts";
import type { FreeSpace } from "../storage/free-space.ts";
import type { BackupService } from "./backup-service.ts";
import { BackupBusyError, type BackupStatus } from "./backup-types.ts";
import type { DailyBackupTimer } from "./daily-backup-timer.ts";

export interface BackupsHandlersDependencies {
  readonly backups: Pick<
    BackupService,
    | "takeSnapshot"
    | "listSnapshots"
    | "status"
    | "currentTarget"
    | "targetFreeBytes"
    | "retention"
    | "changeRetention"
  >;
  readonly timer: Pick<DailyBackupTimer, "nextRunAt">;
  /** The data volume's free space. */
  readonly freeSpace: FreeSpace;
  /** For the upload reserve, which the data volume's free space is shown against. */
  readonly fileSettings: Pick<FileSettings, "current">;
  readonly installMethod: InstallMethod;
  /** Where each change of the counts kept is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
}

/**
 * The handlers of Settings › Backups (docs/installation/decisions/0015-backups-screen.md): what
 * the backups did and keep, Back up now, and how many are kept. The target is set by the
 * `backup-target` command alone, and restore stays a server command, so neither has a route.
 */
export function createBackupsHandlers(dependencies: BackupsHandlersDependencies): RouteHandlers {
  const { backups, auditLog } = dependencies;

  return {
    ...handle(backupsRoutes.getBackups, async (_input, context) => ({
      status: 200,
      body: await answer(dependencies, context),
    })),
    ...handle(backupsRoutes.takeBackup, async (_input, context) => {
      try {
        await backups.takeSnapshot("manual");
      } catch (error) {
        if (error instanceof BackupBusyError) {
          throw new HttpProblem(409, problemTypes.backupBusy, {
            detail: "Another backup is running; try again once it is done.",
          });
        }
        // The error may name folders on the server: the log keeps it, the answer never does.
        context.log.error({ err: error }, "A backup by hand failed");
        throw new HttpProblem(500, problemTypes.backupFailed, {
          detail: "The snapshot couldn't be taken; the server's log says why.",
        });
      }
      return { status: 201, body: await answer(dependencies, context) };
    }),
    ...handle(backupsRoutes.getBackupRetention, () => ({
      status: 200,
      body: backups.retention(),
    })),
    ...handle(backupsRoutes.changeBackupRetention, ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      const before = backups.retention();
      backups.changeRetention(body, context.caller.memberId);
      const after = backups.retention();
      recordSettingsChange(auditLog, context, { setting: "backup-retention", before, after });
      return { status: 200, body: after };
    }),
  };
}

async function answer(
  dependencies: BackupsHandlersDependencies,
  context: RequestContext,
): Promise<BackupStatusAnswer> {
  const { backups, timer, freeSpace, fileSettings, installMethod } = dependencies;
  const status = backups.status();
  const target = backups.currentTarget();
  const snapshots = await backups.listSnapshots();
  return {
    installMethod,
    failing: failing(status),
    lastSnapshot:
      status.lastSnapshot === undefined
        ? null
        : { ...status.lastSnapshot, at: status.lastSnapshot.at.toISOString() },
    nextRunAt: nextRunAt(timer, context),
    snapshots: snapshots.map((snapshot) => ({
      name: snapshot.name,
      kind: snapshot.kind,
      takenAt: snapshot.takenAt.toISOString(),
      path: snapshot.path,
      bytes: snapshot.bytes,
    })),
    target:
      target === undefined
        ? null
        : {
            folder: target.folder,
            freeBytes: await readFreeBytes(
              async () => (await backups.targetFreeBytes()) ?? null,
              "the target folder",
              context,
            ),
          },
    lastArchive:
      status.lastArchive === undefined
        ? null
        : { ...status.lastArchive, at: status.lastArchive.at.toISOString() },
    dataVolume: {
      freeBytes: await readFreeBytes(() => freeSpace.availableBytes(), "the data volume", context),
      reserveBytes: fileSettings.current().freeSpaceReserveBytes,
    },
  };
}

function failing(status: BackupStatus): BackupStatusAnswer["failing"] {
  const { dailyFailure, lastDailyDay } = status;
  if (dailyFailure === undefined || lastDailyDay === undefined) return null;
  return { context: dailyFailure, day: lastDailyDay };
}

/** Null when the timer can't work it out, as when the status can't be read; the screen still loads. */
function nextRunAt(
  timer: BackupsHandlersDependencies["timer"],
  context: RequestContext,
): string | null {
  try {
    return timer.nextRunAt().toISOString();
  } catch (error) {
    context.log.warn({ err: error }, "Couldn't work out the daily backup's next run");
    return null;
  }
}

/** A free space that can't be read, such as an unplugged disk's, is null, so the screen still loads. */
async function readFreeBytes(
  read: () => Promise<number | null>,
  volume: string,
  context: RequestContext,
): Promise<number | null> {
  try {
    return await read();
  } catch (error) {
    context.log.warn({ err: error }, `Couldn't read the free space of ${volume}`);
    return null;
  }
}
