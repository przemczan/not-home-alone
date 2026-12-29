import type { NotificationDelivery } from "./platform/notifications/index.ts";
import {
  CONNECTIONS_NEED_UPDATE,
  WEBHOOKS_TO_SET_UP_AGAIN,
} from "./platform/notifications/platform-notification-types.ts";

/** Where both alerts lead: the connections and the webhooks. */
const INTEGRATIONS_PATH = "/settings/integrations";

/** The admins' alerts that home or away ended, each only when it applies. */
export async function sendHomeOrAwayEndedAlerts(
  delivery: Pick<NotificationDelivery, "deliver">,
  affected: {
    readonly mayAnyConnectionKnow: boolean;
    /** Their names. */
    readonly webhooksToSetUpAgain: readonly string[];
  },
): Promise<void> {
  const { mayAnyConnectionKnow, webhooksToSetUpAgain } = affected;
  const toAdmins = { recipients: { kind: "admins" }, link: INTEGRATIONS_PATH } as const;
  if (mayAnyConnectionKnow) {
    await delivery.deliver({ type: CONNECTIONS_NEED_UPDATE, params: {}, ...toAdmins });
  }
  if (webhooksToSetUpAgain.length > 0) {
    await delivery.deliver({
      type: WEBHOOKS_TO_SET_UP_AGAIN,
      params: { names: webhooksToSetUpAgain.join(", ") },
      ...toAdmins,
    });
  }
}
