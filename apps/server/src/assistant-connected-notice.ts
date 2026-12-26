import type { AssistantConnectedNotice } from "./modules/accounts/index.ts";
import type { Logger } from "./platform/logger.ts";
import type { NotificationDelivery } from "./platform/notifications/index.ts";
import { ASSISTANT_CONNECTED } from "./platform/notifications/platform-notification-types.ts";

/** Where the notification leads: the member's assistants, to end one that isn't theirs. */
const OWN_ASSISTANTS_PATH = "/account/assistants";

/**
 * Accounts' notice that an assistant was connected, sent as the platform's `assistant-connected`
 * notification to its member. The app gets its tokens without waiting for it, and a failure is
 * logged here.
 */
export function deliveredAssistantConnectedNotice(
  delivery: Pick<NotificationDelivery, "deliver">,
  logger: Logger,
): AssistantConnectedNotice {
  const send = async (memberId: string, name: string): Promise<void> => {
    try {
      await delivery.deliver({
        type: ASSISTANT_CONNECTED,
        recipients: { kind: "members", memberIds: [memberId] },
        params: { name },
        link: OWN_ASSISTANTS_PATH,
      });
    } catch (error) {
      logger.error({ err: error, memberId }, "The assistant connected notice couldn't be sent");
    }
  };
  return {
    assistantConnected: ({ memberId, name }) => {
      void send(memberId, name);
    },
  };
}
