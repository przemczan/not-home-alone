import type { BackupRetention } from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { backupRetention } from "../database/schema.ts";

/** What an instance keeps until an admin changes it. */
export const DEFAULT_BACKUP_RETENTION: BackupRetention = {
  dailyAndManual: 7,
  preUpdate: 3,
  preRestore: 3,
  archives: 7,
};

const RETENTION_ROW_ID = 1;

/**
 * How many backups of each kind are kept, as Settings › Backups sets it, read from the database on
 * every call so a change applies to the next backup, the `backup` command's too, with no restart.
 */
export class BackupRetentionStore {
  readonly #db: Db;
  readonly #clock: Clock;

  constructor(db: Db, clock: Clock) {
    this.#db = db;
    this.#clock = clock;
  }

  current(): BackupRetention {
    const row = this.#db
      .select({
        dailyAndManual: backupRetention.dailyAndManual,
        preUpdate: backupRetention.preUpdate,
        preRestore: backupRetention.preRestore,
        archives: backupRetention.archives,
      })
      .from(backupRetention)
      .where(eq(backupRetention.id, RETENTION_ROW_ID))
      .get();
    return row ?? DEFAULT_BACKUP_RETENTION;
  }

  change(retention: BackupRetention, byMemberId: string): void {
    const row = { ...retention, changedAt: this.#clock.now(), changedByMemberId: byMemberId };
    this.#db
      .insert(backupRetention)
      .values({ id: RETENTION_ROW_ID, ...row })
      .onConflictDoUpdate({ target: backupRetention.id, set: row })
      .run();
  }
}
