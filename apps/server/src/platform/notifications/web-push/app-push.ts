import { randomUUID } from "node:crypto";
import type { PushAction, PushPayload } from "@nothomealone/contracts";
import type { Clock } from "../../clock.ts";
import type { Logger } from "../../logger.ts";
import type { NotificationParams, NotificationRecipients } from "../notification-recipients.ts";
import type { NotificationTextRenderer } from "../notification-text.ts";
import type { SendQueue } from "../send-queue.ts";
import { PUSH_TEXT_LIMITS, pushToDevice } from "./push-delivery.ts";
import type { PushResult, PushSender } from "./push-sender.ts";
import type { PushSubscriptions } from "./push-subscriptions.ts";

/**
 * Two minutes: an app push asks the phone to act now, and one that arrives later would only act on
 * a question nobody waits for any more (docs/location/decisions/0007-live-position-and-locate-now.md).
 */
export const APP_PUSH_TTL_SECONDS = 2 * 60;

/** A push a module sends a member's mobile app, which asks the app to do something. */
export interface AppPushRequest {
  readonly memberId: string;
  /** The module's translation namespace, the title's and the app's notification channel's. */
  readonly namespace: string;
  /** The title, a key in `namespace`, rendered in the member's language. */
  readonly titleKey: string;
  readonly params?: NotificationParams;
  /** The app's path a tap opens, starting with `/`. */
  readonly link: string;
  /** A newer push of the same tag replaces the one shown, and one still waiting at the push service. */
  readonly tag: string;
  readonly action: PushAction;
}

/**
 * Pushes to a member's mobile app outside the notification types
 * (docs/notifications/spec.md#push-payload): no per-type switches or quiet hours, nothing in the
 * in-app list, never emailed. Only the app's registrations get it, never a browser's.
 */
export interface ModuleAppPush {
  /**
   * Queues the push, encrypted, to each of the member's mobile-app registrations, and answers how
   * many at once, before any push service answers: 0 when they have none, or are disabled.
   */
  send(request: AppPushRequest): number;
}

export interface AppPushDependencies {
  readonly recipients: Pick<NotificationRecipients, "find">;
  readonly subscriptions: Pick<PushSubscriptions, "forMembers" | "removeById" | "markSent">;
  readonly sender: PushSender;
  readonly texts: Pick<NotificationTextRenderer, "render">;
  readonly queue: SendQueue;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** {@link ModuleAppPush} through web push's own sender and queue, as the web-push channel sends. */
export class AppPush implements ModuleAppPush {
  readonly #dependencies: AppPushDependencies;

  constructor(dependencies: AppPushDependencies) {
    this.#dependencies = dependencies;
  }

  send(request: AppPushRequest): number {
    const { recipients, subscriptions, texts, queue } = this.#dependencies;
    const recipient = recipients.find([request.memberId])[0];
    // A disabled member can't sign in, so a push would only reach a phone they no longer use.
    if (recipient === undefined || recipient.disabled) return 0;
    const devices = subscriptions
      .forMembers([request.memberId])
      .filter((subscription) => subscription.kind === "mobile-app");
    if (devices.length === 0) return 0;
    const text = texts.render(
      {
        namespace: request.namespace,
        titleKey: request.titleKey,
        bodyKey: null,
        params: request.params ?? {},
      },
      recipient.language,
      PUSH_TEXT_LIMITS,
    );
    // The payload of docs/notifications/spec.md#push-payload; its id is no in-app notification's.
    const payload: PushPayload = {
      v: 1,
      id: randomUUID(),
      namespace: request.namespace,
      title: text.title,
      body: "",
      link: request.link,
      tag: request.tag,
      action: request.action,
    };
    for (const device of devices) {
      queue.add(async () => {
        const result = await pushToDevice(this.#dependencies, device, payload, {
          ttlSeconds: APP_PUSH_TTL_SECONDS,
          urgency: "high",
        });
        this.#logged(request, device.id, result);
      });
    }
    return devices.length;
  }

  /**
   * Each push service's answer, at info for a sent one too: an app push is rare and asked for by a
   * member waiting on it, so the log shows whether it went out.
   */
  #logged(request: AppPushRequest, subscriptionId: string, result: PushResult): void {
    const details = {
      action: request.action,
      namespace: request.namespace,
      memberId: request.memberId,
      subscriptionId,
    };
    switch (result.outcome) {
      case "sent":
        this.#dependencies.logger.info(details, "App push sent");
        return;
      case "gone":
        this.#dependencies.logger.info({ ...details, status: result.status }, "App push gone");
        return;
      case "failed":
        this.#dependencies.logger.warn(
          { ...details, status: result.status, reason: result.reason },
          "App push refused",
        );
        return;
    }
  }
}
