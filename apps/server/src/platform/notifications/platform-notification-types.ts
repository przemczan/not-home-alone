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

/**
 * An assistant was connected to a member's account, so one they didn't make is noticed
 * (docs/integrations/assistants.md#connecting). Param: `name`, which the app gave itself.
 */
export const ASSISTANT_CONNECTED = "assistant-connected";

function platformType(
  name: string,
  audience: ModuleNotificationType["audience"],
): ModuleNotificationType {
  return {
    name,
    titleKey: `${name}.title`,
    bodyKey: `${name}.body`,
    settingsLabelKey: `types.${name}`,
    audience,
  };
}

/**
 * The platform's own notification types, which belong to no module and have no prefix, their texts
 * in the `notifications` namespace: the admin alerts, and what concerns a member's own account. A
 * type whose params give a `context` has its texts as i18next context variants, such as
 * `body_reserve`.
 */
export const platformNotificationTypes: readonly ModuleNotificationType[] = [
  platformType(ADMIN_RESET, "admins"),
  platformType(FREE_SPACE_LOW, "admins"),
  platformType(BACKUP_FAILED, "admins"),
  platformType(BACKUPS_WORK_AGAIN, "admins"),
  platformType(ASSISTANT_CONNECTED, "members"),
];
