import { eq } from "drizzle-orm";
import type { Db } from "../database/open.ts";
import { backupStatus } from "../database/schema.ts";
import type { ArchiveOutcome, BackupStatus } from "./backup-types.ts";
import type { SnapshotKind } from "./layout.ts";

const STATUS_ROW_ID = 1;

type StatusRow = typeof backupStatus.$inferSelect;
type StatusChange = Partial<Omit<StatusRow, "id">>;

/**
 * The one `backup_status` row: the backups' last results, for Settings › Backups
 * (docs/installation/decisions/0015-backups-screen.md), and what the daily run needs to alert once
 * per failed day (docs/installation/decisions/0016-backup-alerts.md). Kept in the database, so a
 * restart, or the `backup` command in its own process, reads and writes the same row.
 */
export class BackupStatusStore {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  status(): BackupStatus {
    const row = this.#row();
    if (row === undefined) {
      return {
        lastSnapshot: undefined,
        lastArchive: undefined,
        lastDailyDay: undefined,
        dailyFailing: false,
      };
    }
    const { lastSnapshotAt, lastSnapshotKind, lastSnapshotOutcome } = row;
    const { lastArchiveAt, lastArchiveOutcome } = row;
    return {
      lastSnapshot:
        lastSnapshotAt === null || lastSnapshotKind === null || lastSnapshotOutcome === null
          ? undefined
          : {
              at: lastSnapshotAt,
              kind: lastSnapshotKind,
              outcome: lastSnapshotOutcome,
              reason: row.lastSnapshotReason,
              bytes: row.lastSnapshotBytes,
            },
      lastArchive:
        lastArchiveAt === null || lastArchiveOutcome === null
          ? undefined
          : { at: lastArchiveAt, outcome: lastArchiveOutcome, reason: row.lastArchiveReason },
      lastDailyDay: row.lastDailyDay ?? undefined,
      dailyFailing: row.dailyFailing,
    };
  }

  /** The last day `backup-failed` was sent for; undefined when none was. */
  alertedDay(): string | undefined {
    return this.#row()?.alertedDay ?? undefined;
  }

  recordSnapshot(snapshot: {
    readonly at: Date;
    readonly kind: SnapshotKind;
    readonly outcome: "ok" | "failed";
    readonly reason: string | null;
    readonly bytes: number | null;
  }): void {
    this.#update({
      lastSnapshotAt: snapshot.at,
      lastSnapshotKind: snapshot.kind,
      lastSnapshotOutcome: snapshot.outcome,
      lastSnapshotReason: snapshot.reason,
      lastSnapshotBytes: snapshot.bytes,
    });
  }

  recordArchive(archive: {
    readonly at: Date;
    readonly outcome: ArchiveOutcome;
    readonly reason: string | null;
  }): void {
    this.#update({
      lastArchiveAt: archive.at,
      lastArchiveOutcome: archive.outcome,
      lastArchiveReason: archive.reason,
    });
  }

  /** Marks the day's daily run done, failed or not. */
  recordDailyRun(day: string, failing: boolean): void {
    this.#update({ lastDailyDay: day, dailyFailing: failing });
  }

  recordAlertedDay(day: string): void {
    this.#update({ alertedDay: day });
  }

  #row(): StatusRow | undefined {
    return this.#db.select().from(backupStatus).where(eq(backupStatus.id, STATUS_ROW_ID)).get();
  }

  #update(change: StatusChange): void {
    this.#db
      .insert(backupStatus)
      .values({ id: STATUS_ROW_ID, ...change })
      .onConflictDoUpdate({ target: backupStatus.id, set: change })
      .run();
  }
}
