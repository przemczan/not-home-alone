import type { PushPayload } from "@nothomealone/contracts";
import type { Clock } from "../../clock.ts";
import type { Logger } from "../../logger.ts";
import {
  bodyKeyOf,
  type DeliveredNotification,
  type NotificationChannel,
} from "../notification-channel.ts";
import type { SendQueue } from "../send-queue.ts";
import type { NotificationTextRenderer } from "../notification-text.ts";
import {
  PUSH_BODY_MAX_LENGTH,
  PUSH_TEXT_LIMITS,
  PUSH_TITLE_MAX_LENGTH,
  pushToDevice,
} from "./push-delivery.ts";
import type { PushSender } from "./push-sender.ts";
import type { PushSubscriptionRecord, PushSubscriptions } from "./push-subscriptions.ts";

export { PUSH_BODY_MAX_LENGTH, PUSH_TITLE_MAX_LENGTH };

/**
 * Six hours: a reminder shown hours late misleads more than it helps, and the in-app list keeps it
 * (docs/notifications/decisions/0005-web-push.md).
 */
export const PUSH_TTL_SECONDS = 6 * 60 * 60;

/** Where a push with no link of its own leads. */
const NOTIFICATIONS_PATH = "/notifications";

export interface WebPushChannelDependencies {
  readonly subscriptions: Pick<PushSubscriptions, "forMembers" | "removeById" | "markSent">;
  readonly sender: PushSender;
  readonly texts: Pick<NotificationTextRenderer, "render">;
  readonly queue: SendQueue;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Web push: each notification goes to every device its recipient turned push on for, a browser or
 * the mobile app (docs/notifications/decisions/0008-mobile-app-push.md). Sending is
 * queued, so `send` answers at once and a slow push service never delays an API answer or the
 * other channels.
 */
export class WebPushChannel implements NotificationChannel {
  readonly key = "web-push";
  readonly #dependencies: WebPushChannelDependencies;

  constructor(dependencies: WebPushChannelDependencies) {
    this.#dependencies = dependencies;
  }

  send(batch: readonly DeliveredNotification[]): void {
    // A disabled member can't sign in, so a push would only show on a device they no longer use.
    const enabled = batch.filter((notification) => !notification.recipient.disabled);
    const subscriptionsByMember = groupedByMember(
      this.#dependencies.subscriptions.forMembers([
        ...new Set(enabled.map((notification) => notification.recipient.memberId)),
      ]),
    );
    for (const notification of enabled) {
      for (const subscription of subscriptionsByMember.get(notification.recipient.memberId) ?? []) {
        this.#dependencies.queue.add(() => this.#push(notification, subscription));
      }
    }
  }

  async #push(
    notification: DeliveredNotification,
    subscription: PushSubscriptionRecord,
  ): Promise<void> {
    const result = await pushToDevice(
      this.#dependencies,
      subscription,
      this.#payloadOf(notification),
      {
        ttlSeconds: PUSH_TTL_SECONDS,
        urgency: "high",
      },
    );
    if (result.outcome === "failed") {
      this.#dependencies.logger.warn(
        {
          subscriptionId: subscription.id,
          notificationId: notification.id,
          status: result.status,
          reason: result.reason,
        },
        "A push service refused a push",
      );
    }
  }

  /** The payload of docs/notifications/spec.md#push-payload, which the devices read. */
  #payloadOf(notification: DeliveredNotification): PushPayload {
    const { type, itemId } = notification;
    const text = this.#dependencies.texts.render(
      {
        namespace: type.namespace,
        titleKey: type.declaration.titleKey,
        bodyKey: bodyKeyOf(notification),
        params: notification.params,
      },
      notification.recipient.language,
      PUSH_TEXT_LIMITS,
    );
    return {
      v: 1,
      id: notification.id,
      namespace: type.namespace,
      title: text.title,
      body: text.body,
      link: notification.link ?? NOTIFICATIONS_PATH,
      tag: itemId === null ? notification.id : `${type.namespace}:${itemId}`,
    };
  }
}

function groupedByMember(
  subscriptions: readonly PushSubscriptionRecord[],
): ReadonlyMap<string, readonly PushSubscriptionRecord[]> {
  const grouped = new Map<string, PushSubscriptionRecord[]>();
  for (const subscription of subscriptions) {
    const list = grouped.get(subscription.memberId) ?? [];
    list.push(subscription);
    grouped.set(subscription.memberId, list);
  }
  return grouped;
}
