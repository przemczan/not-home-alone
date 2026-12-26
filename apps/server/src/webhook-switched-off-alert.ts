import type { Logger } from "./platform/logger.ts";
import type { ModuleAdminAlerts } from "./platform/modules/index.ts";
import type { NotificationDelivery } from "./platform/notifications/index.ts";
import { WEBHOOK_SWITCHED_OFF } from "./platform/notifications/platform-notification-types.ts";

/** Where the alert leads: the webhooks, to read what failed and switch it on again. */
const INTEGRATIONS_PATH = "/settings/integrations";

/** The admins' `webhook-switched-off` alert; a failure to send it is logged here. */
export async function sendWebhookSwitchedOffAlert(
  delivery: Pick<NotificationDelivery, "deliver">,
  logger: Logger,
  { name, reason }: Parameters<ModuleAdminAlerts["webhookSwitchedOff"]>[0],
): Promise<void> {
  try {
    await delivery.deliver({
      type: WEBHOOK_SWITCHED_OFF,
      recipients: { kind: "admins" },
      params: { context: reason, name },
      link: INTEGRATIONS_PATH,
    });
  } catch (error) {
    logger.error({ err: error }, "The webhook switched off alert couldn't be sent");
  }
}
