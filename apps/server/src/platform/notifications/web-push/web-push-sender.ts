import webPush, { type PushSubscription, type RequestOptions } from "web-push";
import type { PushDelivery, PushResult, PushSender, PushTarget } from "./push-sender.ts";
import type { VapidKeys } from "./vapid-keys.ts";

/** How long a push service may take to answer before the push counts as failed. */
export const PUSH_TIMEOUT_MS = 10_000;

/** The {@link PushSender} of web-push, the RFC 8291 and 8292 reference library. */
export class WebPushSender implements PushSender {
  readonly #vapidKeys: VapidKeys;

  constructor(vapidKeys: VapidKeys) {
    this.#vapidKeys = vapidKeys;
  }

  async send(target: PushTarget, payload: string, delivery: PushDelivery): Promise<PushResult> {
    try {
      await webPush.sendNotification(
        webPushSubscription(target),
        payload,
        webPushOptions(this.#vapidKeys, delivery),
      );
      return { outcome: "sent" };
    } catch (error) {
      return resultOfFailure(error);
    }
  }
}

/** The target as web-push takes it, its keys base64url. */
export function webPushSubscription(target: PushTarget): PushSubscription {
  return {
    endpoint: target.endpoint,
    keys: {
      p256dh: Buffer.from(target.p256dh).toString("base64url"),
      auth: Buffer.from(target.auth).toString("base64url"),
    },
  };
}

/** How web-push encrypts, signs and sends a push. */
export function webPushOptions(vapidKeys: VapidKeys, delivery: PushDelivery): RequestOptions {
  return {
    vapidDetails: vapidKeys,
    TTL: delivery.ttlSeconds,
    urgency: delivery.urgency,
    contentEncoding: "aes128gcm",
    timeout: PUSH_TIMEOUT_MS,
  };
}

function resultOfFailure(error: unknown): PushResult {
  if (error instanceof webPush.WebPushError) {
    if (error.statusCode === 404 || error.statusCode === 410) {
      return { outcome: "gone", status: error.statusCode };
    }
    return { outcome: "failed", status: error.statusCode, reason: error.body || error.message };
  }
  return {
    outcome: "failed",
    status: null,
    reason: error instanceof Error ? error.message : String(error),
  };
}
