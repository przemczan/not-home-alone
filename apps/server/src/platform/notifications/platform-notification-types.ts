import type { ModuleNotificationType } from "../modules/module-definition.ts";

/** The namespace the platform's notification texts are in. */
export const PLATFORM_NOTIFICATION_NAMESPACE = "notifications";

/**
 * An admin was reset from the server by `reset-admin`
 * (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md). Params: `adminName`,
 * the reset admin's display name at the time.
 */
export const ADMIN_RESET = "admin-reset";

/**
 * Free space on the data volume fell under a line of the upload reserve
 * (docs/installation/decisions/0017-free-space-alert.md). Params: `context`, `twiceReserve` or
 * `reserve`, the line crossed; `free` and `reserve`, in GB with one decimal.
 */
export const FREE_SPACE_LOW = "free-space-low";

/**
 * A daily backup failed (docs/installation/decisions/0016-backup-alerts.md). Params: `context`, the
 * reason: `target-missing`, `not-mounted`, `not-writable`, `out-of-space` or `snapshot-failed`;
 * `day`, the failed day as `YYYY-MM-DD`. Part 12 (Installation, updates and backups) fires it from
 * the backup run, once per failed day.
 */
export const BACKUP_FAILED = "backup-failed";

/**
 * The next daily backup after a failure succeeded (docs/installation/decisions/0016-backup-alerts.md).
 * No params. Part 12 (Installation, updates and backups) fires it from the backup run.
 */
export const BACKUPS_WORK_AGAIN = "backups-work-again";

function adminAlert(name: string): ModuleNotificationType {
  return {
    name,
    titleKey: `${name}.title`,
    bodyKey: `${name}.body`,
    settingsLabelKey: `types.${name}`,
    audience: "admins",
  };
}

/**
 * The platform's own notification types, which belong to no module and have no prefix, their texts
 * in the `notifications` namespace. Admin-only types are platform types. A type whose params give a
 * `context` has its texts as i18next context variants, such as `body_reserve`.
 */
export const platformNotificationTypes: readonly ModuleNotificationType[] = [
  adminAlert(ADMIN_RESET),
  adminAlert(FREE_SPACE_LOW),
  adminAlert(BACKUP_FAILED),
  adminAlert(BACKUPS_WORK_AGAIN),
];
