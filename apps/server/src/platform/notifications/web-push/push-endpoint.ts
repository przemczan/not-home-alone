import type { PushSubscriptionJson } from "@nothomealone/contracts";

/**
 * The push services the server sends to: an endpoint elsewhere would have the server send requests
 * wherever a member points it (docs/notifications/decisions/0005-web-push.md). A host is either
 * one of these or under a `*.` one.
 */
export const allowedPushHosts: readonly string[] = [
  "fcm.googleapis.com",
  "*.push.services.mozilla.com",
  "*.push.apple.com",
  "*.notify.windows.com",
];

const P256DH_BYTES = 65;
/** The first byte of an uncompressed P-256 point. */
const UNCOMPRESSED_POINT = 0x04;
const AUTH_BYTES = 16;

/** A subscription the server accepts, its keys decoded. */
export interface CheckedPushSubscription {
  readonly endpoint: string;
  readonly p256dh: Buffer;
  readonly auth: Buffer;
}

/** Why a subscription is refused. */
export type PushSubscriptionRefusal = "service-not-allowed" | "invalid-keys";

export type PushSubscriptionCheck =
  | { readonly ok: true; readonly subscription: CheckedPushSubscription }
  | { readonly ok: false; readonly refusal: PushSubscriptionRefusal };

/** Whether the endpoint is https on one of {@link allowedPushHosts}, on the default port. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  const host = url.hostname;
  return allowedPushHosts.some((allowed) =>
    allowed.startsWith("*.") ? host.endsWith(allowed.slice(1)) : host === allowed,
  );
}

/** Checks a browser's subscription: its endpoint, and its keys' lengths. */
export function checkPushSubscription(json: PushSubscriptionJson): PushSubscriptionCheck {
  if (!isAllowedPushEndpoint(json.endpoint)) return { ok: false, refusal: "service-not-allowed" };
  const p256dh = Buffer.from(json.keys.p256dh, "base64url");
  const auth = Buffer.from(json.keys.auth, "base64url");
  if (
    p256dh.length !== P256DH_BYTES ||
    p256dh[0] !== UNCOMPRESSED_POINT ||
    auth.length !== AUTH_BYTES
  ) {
    return { ok: false, refusal: "invalid-keys" };
  }
  return { ok: true, subscription: { endpoint: json.endpoint, p256dh, auth } };
}
