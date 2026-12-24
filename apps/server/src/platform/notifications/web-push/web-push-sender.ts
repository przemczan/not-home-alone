import webPush, { type PushSubscription, type RequestOptions } from "web-push";
import { sendPinnedRequest } from "./pinned-request.ts";
import { pushAddressesOf } from "./push-endpoint.ts";
import type { PushDelivery, PushResult, PushSender, PushTarget } from "./push-sender.ts";
import { systemHostResolver, type HostResolver } from "../../outgoing-requests/public-address.ts";
import type { VapidKeys } from "./vapid-keys.ts";

/** How long a push service may take to answer before the push counts as failed. */
export const PUSH_TIMEOUT_MS = 10_000;

export interface WebPushSenderOptions {
  /** The system's by default; tests stub it. */
  readonly resolver?: HostResolver;
}

/**
 * The server's {@link PushSender}: web-push, the RFC 8291 and 8292 reference library, encrypts and
 * signs each push, which is sent to an address resolved and checked just before, and connected to
 * as checked (docs/notifications/decisions/0008-mobile-app-push.md).
 */
export class WebPushSender implements PushSender {
  readonly #vapidKeys: VapidKeys;
  readonly #resolver: HostResolver;

  constructor(vapidKeys: VapidKeys, options: WebPushSenderOptions = {}) {
    this.#vapidKeys = vapidKeys;
    this.#resolver = options.resolver ?? systemHostResolver;
  }

  async send(target: PushTarget, payload: string, delivery: PushDelivery): Promise<PushResult> {
    try {
      const details = webPush.generateRequestDetails(
        webPushSubscription(target),
        payload,
        webPushOptions(this.#vapidKeys, delivery),
      );
      const [first, ...others] =
        (await pushAddressesOf(target.endpoint, target.kind, this.#resolver)) ?? [];
      if (first === undefined) {
        return {
          outcome: "failed",
          status: null,
          reason: "The push service's host doesn't resolve to an address a push may go to",
        };
      }
      const status = await sendPinnedRequest({
        url: new URL(details.endpoint),
        addresses: [first, ...others],
        method: details.method,
        headers: details.headers,
        body: details.body,
        timeoutMs: PUSH_TIMEOUT_MS,
      });
      return pushResultOf(status);
    } catch (error) {
      return {
        outcome: "failed",
        status: null,
        reason: error instanceof Error ? error.message : String(error),
      };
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

/** How web-push encrypts and signs a push, and the headers it sends with it. */
export function webPushOptions(vapidKeys: VapidKeys, delivery: PushDelivery): RequestOptions {
  return {
    vapidDetails: vapidKeys,
    TTL: delivery.ttlSeconds,
    urgency: delivery.urgency,
    topic: delivery.topic,
    contentEncoding: "aes128gcm",
  };
}

/**
 * What a push service's status means. A redirect counts as failed, as following it could lead
 * anywhere.
 */
export function pushResultOf(status: number): PushResult {
  if (status >= 200 && status < 300) return { outcome: "sent" };
  if (status === 404 || status === 410) return { outcome: "gone", status };
  return { outcome: "failed", status, reason: `The push service answered ${String(status)}` };
}
