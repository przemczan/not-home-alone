import type { PushSubscriptionJson } from "@nothomealone/contracts";
import {
  hostnameOf,
  publicAddressesOf,
  type HostResolver,
  type ResolvedAddress,
} from "../../outgoing-requests/public-address.ts";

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

/**
 * What made a subscription, from its session: a browser's endpoint must be on
 * {@link allowedPushHosts}, the mobile app's may be any UnifiedPush distributor's at a public
 * address (docs/notifications/decisions/0008-mobile-app-push.md).
 */
export type PushSubscriptionKind = "browser" | "mobile-app";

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

/** The endpoint when it is https on the default port, with no user or password; else null. */
function plainHttpsUrl(endpoint: string): URL | null {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") {
    return null;
  }
  return url;
}

function isListedHost(host: string): boolean {
  return allowedPushHosts.some((allowed) =>
    allowed.startsWith("*.") ? host.endsWith(allowed.slice(1)) : host === allowed,
  );
}

/** Whether the endpoint is https on one of {@link allowedPushHosts}, on the default port. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  const url = plainHttpsUrl(endpoint);
  return url !== null && isListedHost(url.hostname);
}

/**
 * The addresses a push to `endpoint` may connect to, resolved now; null when it may be sent
 * nowhere. A listed host's are whatever it resolves to; an app's other host's must all be public,
 * and a browser's must be listed.
 */
export async function pushAddressesOf(
  endpoint: string,
  kind: PushSubscriptionKind,
  resolver: HostResolver,
): Promise<readonly ResolvedAddress[] | null> {
  const url = plainHttpsUrl(endpoint);
  if (url === null) return null;
  const hostname = hostnameOf(url);
  if (isListedHost(url.hostname)) {
    try {
      const addresses = await resolver.resolve(hostname);
      return addresses.length === 0 ? null : addresses;
    } catch {
      return null;
    }
  }
  return kind === "mobile-app" ? publicAddressesOf(hostname, resolver) : null;
}

/** Whether a subscription of `kind` may have `endpoint`, resolving an app's unlisted host. */
async function isAcceptedEndpoint(
  endpoint: string,
  kind: PushSubscriptionKind,
  resolver: HostResolver,
): Promise<boolean> {
  if (isAllowedPushEndpoint(endpoint)) return true;
  return kind === "mobile-app" && (await pushAddressesOf(endpoint, kind, resolver)) !== null;
}

/** Checks a device's subscription: its endpoint for its kind, and its keys' lengths. */
export async function checkPushSubscription(
  json: PushSubscriptionJson,
  kind: PushSubscriptionKind,
  resolver: HostResolver,
): Promise<PushSubscriptionCheck> {
  if (!(await isAcceptedEndpoint(json.endpoint, kind, resolver))) {
    return { ok: false, refusal: "service-not-allowed" };
  }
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
