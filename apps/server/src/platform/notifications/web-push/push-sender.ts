/** A device's subscription as a push is sent to it. */
export interface PushTarget {
  readonly endpoint: string;
  /** The browser's P-256 public key, 65 bytes. */
  readonly p256dh: Uint8Array;
  /** The browser's authentication secret, 16 bytes. */
  readonly auth: Uint8Array;
}

/** How long a push service keeps a push for an offline device, and how urgent it is. */
export interface PushDelivery {
  readonly ttlSeconds: number;
  readonly urgency: "very-low" | "low" | "normal" | "high";
}

/**
 * What the push service answered: `sent` for 2xx, `gone` for 404 or 410, when the subscription
 * no longer exists, and `failed` for anything else, a timeout included.
 */
export type PushResult =
  | { readonly outcome: "sent" }
  | { readonly outcome: "gone"; readonly status: number }
  | { readonly outcome: "failed"; readonly status: number | null; readonly reason: string };

/**
 * Sends one encrypted push (RFC 8291) signed with the server's VAPID keys (RFC 8292). The server
 * sends through web-push; tests pass a fake, which reaches no push service.
 */
export interface PushSender {
  send(target: PushTarget, payload: string, delivery: PushDelivery): Promise<PushResult>;
}
