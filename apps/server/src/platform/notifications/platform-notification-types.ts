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
 * The AI provider refuses calls until an admin does something, sent once until a call works again
 * (docs/integrations/ai-provider.md#when-it-fails). Params: `context`, the reason, one of the
 * contracts' `aiProviderAdminReasons`.
 */
export const AI_PROVIDER_NEEDS_ADMIN = "ai-provider-needs-admin";

/**
 * The server switched a webhook off by itself (docs/integrations/webhooks.md#retries-and-giving-up).
 * Params: `context`, the reason, one of the contracts' `webhookEndReasons`; `name`, the webhook's.
 */
export const WEBHOOK_SWITCHED_OFF = "webhook-switched-off";

/**
 * What connections learn of home or away ended with the update, and a connection that may know which
 * places members are at reads it (docs/integrations/decisions/0008-places-for-connections.md).
 * No params. Sent once, after that update.
 */
export const CONNECTIONS_NEED_UPDATE = "connections-need-update";

/**
 * Webhooks were told of home or away, which ended with the update
 * (docs/integrations/decisions/0008-places-for-connections.md). Param: `names`, theirs, joined with
 * commas. Sent once, after that update.
 */
export const WEBHOOKS_TO_SET_UP_AGAIN = "webhooks-to-set-up-again";

/**
 * An assistant was connected to a member's account, so one they didn't make is noticed
 * (docs/integrations/assistants.md#connecting). Param: `name`, which the app gave itself.
 */
export const ASSISTANT_CONNECTED = "assistant-connected";

/**
 * A connection, such as Home Assistant, tells members something
 * (docs/integrations/home-assistant.md#sending-a-notification). Params: `connectionName`, `title`
 * and `text`, empty for none, which {@link CONNECTION_MESSAGE_BODY_KEY} shows when there is one.
 */
export const CONNECTION_MESSAGE = "connection-message";
export const CONNECTION_MESSAGE_BODY_KEY = `${CONNECTION_MESSAGE}.body`;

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
 * in the `notifications` namespace: the admin alerts, what concerns a member's own account, and
 * connections' messages. A type whose params give a `context` has its texts as i18next context
 * variants, such as `body_reserve`.
 */
export const platformNotificationTypes: readonly ModuleNotificationType[] = [
  platformType(ADMIN_RESET, "admins"),
  platformType(FREE_SPACE_LOW, "admins"),
  platformType(BACKUP_FAILED, "admins"),
  platformType(BACKUPS_WORK_AGAIN, "admins"),
  platformType(AI_PROVIDER_NEEDS_ADMIN, "admins"),
  platformType(WEBHOOK_SWITCHED_OFF, "admins"),
  platformType(CONNECTIONS_NEED_UPDATE, "admins"),
  platformType(WEBHOOKS_TO_SET_UP_AGAIN, "admins"),
  platformType(ASSISTANT_CONNECTED, "members"),
  {
    // No body of its own, as a connection may send a title alone.
    name: CONNECTION_MESSAGE,
    titleKey: `${CONNECTION_MESSAGE}.title`,
    settingsLabelKey: `types.${CONNECTION_MESSAGE}`,
    audience: "members",
  },
];
