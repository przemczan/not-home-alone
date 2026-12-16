import { z } from "zod";
import { defineRoute, noContent } from "./route.ts";

/** The longest push service address a browser's subscription may have. */
export const PUSH_ENDPOINT_MAX_LENGTH = 2048;

/** A base64url text, without padding, as a browser's `PushSubscription.toJSON()` gives its keys. */
const base64UrlSchema = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

/**
 * A browser's push subscription, exactly as `PushSubscription.toJSON()` gives it; the server checks
 * the address and the keys' lengths.
 */
export const pushSubscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(PUSH_ENDPOINT_MAX_LENGTH)
      .describe(
        "The push service's address of the subscription: https on a known push service, or for the mobile app any UnifiedPush distributor's at a public address.",
      ),
    expirationTime: z
      .number()
      .nullable()
      .optional()
      .describe("When the browser says the subscription expires; ignored."),
    keys: z
      .object({
        p256dh: base64UrlSchema.describe("The browser's P-256 public key, base64url."),
        auth: base64UrlSchema.describe("The browser's authentication secret, base64url."),
      })
      .describe("The keys the push is encrypted for."),
  })
  .describe("The device's push subscription, as `PushSubscription.toJSON()` gives it.");

export type PushSubscriptionJson = z.infer<typeof pushSubscriptionSchema>;

export const webPushSchema = z
  .strictObject({
    vapidPublicKey: z
      .string()
      .describe(
        "The server's VAPID public key, base64url, which the browser subscribes with as `applicationServerKey`.",
      ),
    sharedDevice: z
      .boolean()
      .describe("Whether the caller's session is on a shared device, where push isn't offered."),
    subscription: z
      .strictObject({
        endpoint: z.string().describe("The push service's address of the subscription."),
      })
      .nullable()
      .describe("The caller's session's push subscription; null while push is off on this device."),
  })
  .describe("Web push on the caller's device.");

export type WebPush = z.infer<typeof webPushSchema>;

/** Web push on the caller's device (docs/notifications/decisions/0005-web-push.md). */
export const webPushRoutes = {
  getWebPush: defineRoute({
    method: "get",
    path: "/api/v1/notifications/push",
    operationId: "getWebPush",
    description:
      "Answers the server's VAPID public key and whether the caller's session, that is this device, has a push subscription.",
    access: "member",
    responses: { 200: webPushSchema },
  }),
  putPushSubscription: defineRoute({
    method: "put",
    path: "/api/v1/notifications/push/subscription",
    operationId: "putPushSubscription",
    description:
      "Turns push on for the caller's session, that is this device, replacing the session's subscription; an address another session had moves to this one. A browser's session registers a browser and the mobile app's session the app; the body can't choose. A session on a shared device is `push-not-on-shared-device`. A browser's address that isn't https on a known push service is `push-service-not-allowed`, and so is the app's when it is neither on that list nor https on the default port, with no user or password, at an address that is public once resolved.",
    access: "member",
    request: { body: pushSubscriptionSchema },
    responses: { 204: noContent("Push is on for this device.") },
  }),
  deletePushSubscription: defineRoute({
    method: "delete",
    path: "/api/v1/notifications/push/subscription",
    operationId: "deletePushSubscription",
    description:
      "Turns push off for the caller's session, that is this device; nothing changes while it is off.",
    access: "member",
    responses: { 204: noContent("Push is off for this device.") },
  }),
} as const;
