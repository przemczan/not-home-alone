import type { Logger } from "../logger.ts";
import type { AuditLog } from "./audit-log.ts";

const HOUR_MS = 60 * 60 * 1000;

export interface AuditRetentionDependencies {
  readonly auditLog: AuditLog;
  /** How many days entries are kept now, read at each purge so a change needs no restart. */
  readonly retentionDays: () => number;
  readonly logger: Logger;
  /** How often to purge; hourly by default. */
  readonly everyMs?: number;
}

/**
 * Deletes the audit log's entries past their retention at start and then every hour. Its timer
 * doesn't keep the process alive; {@link AuditRetention.stop} clears it.
 */
export class AuditRetention {
  readonly #dependencies: AuditRetentionDependencies;
  #timer: NodeJS.Timeout | undefined;

  constructor(dependencies: AuditRetentionDependencies) {
    this.#dependencies = dependencies;
  }

  start(): void {
    this.purge();
    this.#timer = setInterval(() => {
      this.purge();
    }, this.#dependencies.everyMs ?? HOUR_MS);
    this.#timer.unref();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  /** Deletes the expired entries now; a failure is logged, and the next purge tries again. */
  purge(): void {
    const { auditLog, retentionDays, logger } = this.#dependencies;
    try {
      const deleted = auditLog.purgeOlderThan(retentionDays());
      if (deleted > 0) logger.info({ deleted }, "Deleted audit log entries past their retention");
    } catch (error) {
      logger.error({ err: error }, "Couldn't delete the audit log's expired entries");
    }
  }
}
