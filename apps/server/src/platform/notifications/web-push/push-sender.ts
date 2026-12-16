import type { PushSubscriptionKind } from "./push-endpoint.ts";

/** A device's subscription as a push is sent to it. */
export interface PushTarget {
  readonly endpoint: string;
  /** Which endpoints the subscription may have, so which addresses a push may connect to. */
  readonly kind: PushSubscriptionKind;
  /** The device's P-256 public key, 65 bytes. */
  readonly p256dh: Uint8Array;
  /** The device's authentication secret, 16 bytes. */
  readonly auth: Uint8Array;
}

/** How long a push service keeps a push for an offline device, how urgent it is, and its topic. */
export interface PushDelivery {
  readonly ttlSeconds: number;
  readonly urgency: "very-low" | "low" | "normal" | "high";
  /** RFC 8030's `Topic`: a newer push of the same topic replaces one still waiting. */
  readonly topic: string;
}

/**
 * What the push service answered: `sent` for 2xx, `gone` for 404 or 410, when the subscription
 * no longer exists, and `failed` for anything else: a redirect, a timeout, or an address the push
 * may no longer be sent to.
 */
export type PushResult =
  | { readonly outcome: "sent" }
  | { readonly outcome: "gone"; readonly status: number }
  | { readonly outcome: "failed"; readonly status: number | null; readonly reason: string };

/**
 * Sends one encrypted push (RFC 8291) signed with the server's VAPID keys (RFC 8292). The server
 * sends with `WebPushSender`; tests pass a fake, which reaches no push service.
 */
export interface PushSender {
  send(target: PushTarget, payload: string, delivery: PushDelivery): Promise<PushResult>;
}
