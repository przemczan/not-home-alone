import type { PushPayload } from "@nothomealone/contracts";
import type { Clock } from "../../clock.ts";
import type { Logger } from "../../logger.ts";
import type { NotificationTextLimits } from "../notification-text.ts";
import type { PushDelivery, PushResult, PushSender } from "./push-sender.ts";
import type { PushSubscriptionRecord, PushSubscriptions } from "./push-subscriptions.ts";
import { topicOf } from "./push-topic.ts";

/** The longest title a push shows; lock screens cut longer ones anyway. */
export const PUSH_TITLE_MAX_LENGTH = 120;
export const PUSH_BODY_MAX_LENGTH = 240;

export const PUSH_TEXT_LIMITS: NotificationTextLimits = {
  titleMaxLength: PUSH_TITLE_MAX_LENGTH,
  bodyMaxLength: PUSH_BODY_MAX_LENGTH,
};

export interface PushToDeviceDependencies {
  readonly subscriptions: Pick<PushSubscriptions, "removeById" | "markSent">;
  readonly sender: PushSender;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Sends one push to one device, its `Topic` from the payload's tag
 * (docs/notifications/spec.md#push-payload), and keeps the subscription in step with the push
 * service's answer: marked sent, or removed once the service says it is gone. A refusal is left to
 * the caller, which logs it with what the push was about.
 */
export async function pushToDevice(
  dependencies: PushToDeviceDependencies,
  subscription: PushSubscriptionRecord,
  payload: PushPayload,
  delivery: Omit<PushDelivery, "topic">,
): Promise<PushResult> {
  const { subscriptions, sender, clock, logger } = dependencies;
  const result = await sender.send(subscription, JSON.stringify(payload), {
    ...delivery,
    topic: topicOf(payload.tag),
  });
  switch (result.outcome) {
    case "sent":
      subscriptions.markSent(subscription.id, clock.now());
      break;
    case "gone":
      subscriptions.removeById(subscription.id);
      logger.info(
        { subscriptionId: subscription.id, status: result.status },
        "Removed a push subscription its push service says is gone",
      );
      break;
    case "failed":
      break;
  }
  return result;
}
