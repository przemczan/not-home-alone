import type { HourlyChore } from "../hourly-chores.ts";
import type { Logger } from "../logger.ts";
import type { AuditLog } from "./audit-log.ts";

export interface AuditRetentionDependencies {
  readonly auditLog: AuditLog;
  /** How many days entries are kept now, read at each purge so a change needs no restart. */
  readonly retentionDays: () => number;
  readonly logger: Logger;
}

/** Deletes the audit log's entries past their retention; one of the server's hourly chores. */
export class AuditRetention implements HourlyChore {
  readonly name = "audit log retention";
  readonly #dependencies: AuditRetentionDependencies;

  constructor(dependencies: AuditRetentionDependencies) {
    this.#dependencies = dependencies;
  }

  run(): void {
    const { auditLog, retentionDays, logger } = this.#dependencies;
    const deleted = auditLog.purgeOlderThan(retentionDays());
    if (deleted > 0) logger.info({ deleted }, "Deleted audit log entries past their retention");
  }
}
