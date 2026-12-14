import { webPushRoutes, type PushSubscriptionJson } from "@nothomealone/contracts";
import { useQuery } from "@tanstack/react-query";
import { callRoute } from "./client.ts";

/** Web push on this device, as the server has it for the caller's session. */
export const webPushQueryKey = ["web-push"] as const;

/** The server's VAPID key, whether this device is shared, and its push subscription, if any. */
export function getWebPush() {
  return callRoute(webPushRoutes.getWebPush);
}

/** Turns push on for this device with the browser's `subscription`, replacing any earlier one. */
export function putPushSubscription(subscription: PushSubscriptionJson): Promise<void> {
  return callRoute(webPushRoutes.putPushSubscription, { body: subscription });
}

/** Turns push off for this device. */
export function deletePushSubscription(): Promise<void> {
  return callRoute(webPushRoutes.deletePushSubscription);
}

/**
 * Web push on this device, as the server has it. Turning it on or off needs the browser too, so
 * the shell does it (shell/push-device.ts) and invalidates this query.
 */
export function useWebPush() {
  return useQuery({ queryKey: webPushQueryKey, queryFn: getWebPush });
}
