import type { AdminResetAlert } from "./modules/accounts/index.ts";
import type { Logger } from "./platform/logger.ts";
import type { NotificationDelivery } from "./platform/notifications/index.ts";
import { ADMIN_RESET } from "./platform/notifications/platform-notification-types.ts";

/** Where the alert leads: the audit log holds the reset's entry. */
const AUDIT_LOG_PATH = "/settings/audit-log";

/**
 * Accounts' admin reset alert, sent as the platform's `admin-reset` notification to the other
 * admins accounts names (docs/notifications/spec.md#admin-alerts). A failure is logged here, never
 * the reset's.
 */
export function deliveredAdminResetAlert(
  delivery: Pick<NotificationDelivery, "deliver">,
  logger: Logger,
): AdminResetAlert {
  return {
    adminReset: async ({ admin, otherAdminIds }) => {
      try {
        await delivery.deliver({
          type: ADMIN_RESET,
          recipients: { kind: "members", memberIds: otherAdminIds },
          params: { adminName: admin.displayName },
          link: AUDIT_LOG_PATH,
        });
      } catch (error) {
        logger.error({ err: error, memberId: admin.id }, "The admin reset alert couldn't be sent");
      }
    },
  };
}
