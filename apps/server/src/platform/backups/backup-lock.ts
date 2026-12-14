import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Database, Db } from "../database/open.ts";
import { backupLock } from "../database/schema.ts";
import { BackupBusyError } from "./backup-types.ts";

/** While `snapshot`, the storage port unlinks nothing; `copy` writes the archive from a whole snapshot. */
export type BackupPhase = "snapshot" | "copy";

const LOCK_ROW_ID = 1;
const MINUTE_MS = 60 * 1000;
/** How long a lock lasts without renewal: a dead run frees it after this. */
export const BACKUP_LOCK_LEASE_MS = 5 * MINUTE_MS;
const RENEW_EVERY_MS = MINUTE_MS;

export interface BackupLockOptions {
  readonly database: Database;
  readonly clock: Clock;
  /** Who takes it, such as `server` or `command`, for the log; the process id is added. */
  readonly holder: string;
  readonly phase: BackupPhase;
  /** Tests only: how often the lock is renewed while held. */
  readonly renewEveryMs?: number;
}

/**
 * The lock a backup runs under: one row in `backup_lock`, so it works across the server and the
 * `backup` command, which are two processes on one database. It is also the snapshot hold of
 * docs/architecture/decisions/0017-write-once-storage-port.md: the storage port asks
 * {@link isSnapshotHeld} before each unlink. The holder renews it every minute; a lock past its
 * lease is a dead run's, and the next run takes it over.
 */
export class BackupLock {
  readonly #db: Db;
  readonly #clock: Clock;
  readonly #holder: string;
  readonly #renewal: NodeJS.Timeout;
  #released = false;

  private constructor(options: BackupLockOptions, holder: string) {
    this.#db = options.database.db;
    this.#clock = options.clock;
    this.#holder = holder;
    this.#renewal = setInterval(() => {
      this.#renew();
    }, options.renewEveryMs ?? RENEW_EVERY_MS);
    this.#renewal.unref();
  }

  /** Takes the lock, or throws {@link BackupBusyError} while another run holds it. */
  static take(options: BackupLockOptions): BackupLock {
    const holder = `${options.holder}:${String(process.pid)}:${randomUUID()}`;
    const now = options.clock.now();
    options.database.db.transaction(
      (tx) => {
        const current = tx.select().from(backupLock).where(eq(backupLock.id, LOCK_ROW_ID)).get();
        if (current !== undefined && current.heldUntil > now) throw new BackupBusyError();
        const row = {
          holder,
          phase: options.phase,
          heldUntil: new Date(now.getTime() + BACKUP_LOCK_LEASE_MS),
        };
        tx.insert(backupLock)
          .values({ id: LOCK_ROW_ID, ...row })
          .onConflictDoUpdate({ target: backupLock.id, set: row })
          .run();
      },
      { behavior: "immediate" },
    );
    return new BackupLock(options, holder);
  }

  /** Moves the run to its next phase, renewing the lease. */
  setPhase(phase: BackupPhase): void {
    this.#update({ phase });
  }

  /** Frees the lock; a second call does nothing. */
  release(): void {
    if (this.#released) return;
    this.#released = true;
    clearInterval(this.#renewal);
    this.#db
      .delete(backupLock)
      .where(and(eq(backupLock.id, LOCK_ROW_ID), eq(backupLock.holder, this.#holder)))
      .run();
  }

  #renew(): void {
    try {
      this.#update({});
    } catch {
      // A busy database is tried again at the next renewal, well within the lease.
    }
  }

  #update(change: { readonly phase?: BackupPhase }): void {
    if (this.#released) return;
    this.#db
      .update(backupLock)
      .set({ ...change, heldUntil: new Date(this.#clock.now().getTime() + BACKUP_LOCK_LEASE_MS) })
      .where(and(eq(backupLock.id, LOCK_ROW_ID), eq(backupLock.holder, this.#holder)))
      .run();
  }
}

/** Whether a live backup, in this process or another, is taking a snapshot now. */
export function isSnapshotHeld(db: Db, now: Date): boolean {
  return (
    db
      .select({ id: backupLock.id })
      .from(backupLock)
      .where(
        and(
          eq(backupLock.id, LOCK_ROW_ID),
          eq(backupLock.phase, "snapshot"),
          gt(backupLock.heldUntil, now),
        ),
      )
      .get() !== undefined
  );
}
