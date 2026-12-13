/**
 * Web push on this device (docs/notifications/decisions/0005-web-push.md): what the browser
 * allows, and its subscription kept in step with the server's. Free of React: the shell and
 * Account › Notifications use it.
 */
import { pushSubscriptionSchema } from "@nothomealone/contracts";
import { deletePushSubscription, getWebPush, putPushSubscription } from "../api/web-push.ts";
import { serviceWorkerRegistration } from "./service-worker.ts";

/**
 * - `unsupported`: the browser has no web push.
 * - `ios-needs-install`: iOS offers push only to an app added to the Home Screen.
 * - `denied`: the member blocked notifications for the app in the browser's settings.
 * - `prompt`: turning push on asks the member first.
 * - `granted`: the member allowed notifications.
 */
export type PushSupport = "unsupported" | "ios-needs-install" | "denied" | "prompt" | "granted";

/** iOS and iPadOS, which shows itself as a Mac with a touch screen. */
function isIos(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    ("standalone" in navigator && navigator.standalone === true) ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

/** What the browser allows of web push. */
export function pushSupport(): PushSupport {
  const hasPush =
    "serviceWorker" in navigator &&
    typeof PushManager !== "undefined" &&
    typeof Notification !== "undefined";
  if (!hasPush) return isIos() && !isStandalone() ? "ios-needs-install" : "unsupported";
  switch (Notification.permission) {
    case "granted":
      return "granted";
    case "denied":
      return "denied";
    default:
      return "prompt";
  }
}

/** The member didn't allow notifications when asked. */
export class PushPermissionNotGranted extends Error {
  constructor() {
    super("Notifications weren't allowed.");
    this.name = "PushPermissionNotGranted";
  }
}

/**
 * The service worker's registration once it is active, which push needs; undefined without one,
 * as in development, where the worker isn't registered.
 */
export async function pushRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  const registering = serviceWorkerRegistration();
  if (registering === undefined) return undefined;
  await registering;
  return navigator.serviceWorker.ready;
}

/**
 * The bytes of a base64url text, as the server gives its VAPID public key. pwa/push.ts has its
 * own: the worker's build must share no module with the app's.
 */
function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** Whether `subscription` was made with `key`; null when the browser doesn't say. */
function madeWithKey(subscription: PushSubscription, key: Uint8Array): boolean | null {
  const own = subscription.options.applicationServerKey;
  if (own === null) return null;
  const bytes = new Uint8Array(own);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

/** Tells the server `subscription`; if it refuses, the browser drops it again. */
async function sendSubscription(subscription: PushSubscription): Promise<void> {
  try {
    await putPushSubscription(pushSubscriptionSchema.parse(subscription.toJSON()));
  } catch (error) {
    await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

function subscribe(
  registration: ServiceWorkerRegistration,
  key: Uint8Array<ArrayBuffer>,
): Promise<PushSubscription> {
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/**
 * Turns push on for this device: asks the member to allow notifications, subscribes with the
 * server's `publicKey` and tells the server. A browser asks only within a click, so call it there,
 * or ask in the click and give the answer as `permission`.
 */
export async function turnOn(
  registration: ServiceWorkerRegistration,
  publicKey: string,
  permission: Promise<NotificationPermission> = Notification.requestPermission(),
): Promise<void> {
  if ((await permission) !== "granted") throw new PushPermissionNotGranted();
  const key = base64UrlToBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription !== null && madeWithKey(subscription, key) !== true) {
    await subscription.unsubscribe();
    subscription = null;
  }
  await sendSubscription(subscription ?? (await subscribe(registration, key)));
}

/** Turns push off for this device: the browser drops the subscription, then the server. */
export async function turnOff(registration: ServiceWorkerRegistration): Promise<void> {
  const subscription = await registration.pushManager.getSubscription().catch(() => null);
  // The server's is what sends; a subscription the browser keeps receives nothing once it is gone.
  await subscription?.unsubscribe().catch(() => false);
  await deletePushSubscription();
}

/**
 * Once after sign-in, puts this device's subscription in step with the server's: one the server
 * doesn't know for this session is dropped, and one made with an earlier key of the server's, as
 * after a new `secret.key`, is made again with the current one. Best effort: never throws.
 */
export async function reconcile(): Promise<void> {
  try {
    if (pushSupport() !== "granted") return;
    const registration = await pushRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (registration === undefined || subscription === null || subscription === undefined) return;
    const server = await getWebPush();
    if (server.subscription?.endpoint !== subscription.endpoint) {
      await subscription.unsubscribe();
      return;
    }
    const key = base64UrlToBytes(server.vapidPublicKey);
    if (madeWithKey(subscription, key) !== false) return;
    await subscription.unsubscribe();
    await sendSubscription(await subscribe(registration, key));
  } catch {
    // Offline or refused: the next sign-in tries again, and the page shows push as it stands.
  }
}

/**
 * On sign-out, the browser drops this device's subscription; the server already ended it with the
 * session. Best effort: never throws.
 */
export async function forgetPushOnThisDevice(): Promise<void> {
  try {
    const support = pushSupport();
    if (support === "unsupported" || support === "ios-needs-install") return;
    // Not waiting for the worker to be active, as pushRegistration() does: sign-out never waits.
    const registration = await serviceWorkerRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch {
    // The server ended the subscription with the session, so nothing is sent to it anyway.
  }
}
