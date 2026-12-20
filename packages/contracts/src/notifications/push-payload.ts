import { z } from "zod";

/**
 * The longest encoded payload the server sends, in bytes: well under the 4 KB FCM and APNs take,
 * with room for the encryption's own bytes (docs/notifications/spec.md#push-payload).
 */
export const PUSH_PAYLOAD_MAX_BYTES = 3000;

/** The length of a push's `Topic` header, RFC 8030's limit (docs/notifications/spec.md#push-payload). */
export const PUSH_TOPIC_LENGTH = 32;

/** What a push may ask the mobile app to do besides showing it. */
export const pushActions = ["locate"] as const;
export type PushAction = (typeof pushActions)[number];

/**
 * What every push carries, encrypted to the device: the web app's service worker and the mobile
 * app read it (docs/notifications/spec.md#push-payload). A reader ignores fields it doesn't know
 * and drops a payload whose `v` it doesn't know, so a field may be added without a new version.
 */
export const pushPayloadSchema = z.object({
  v: z.literal(1).describe("The payload's version; a reader drops one it doesn't know."),
  id: z
    .string()
    .min(1)
    .describe("The notification's id, the same as the in-app one's, which a tap marks read."),
  namespace: z
    .string()
    .min(1)
    .describe(
      "The notification type's module namespace, such as `chat` or `shopping-list`; the app keeps a notification channel per module.",
    ),
  title: z.string().describe("The title, rendered in the recipient's language."),
  body: z.string().describe("The body, rendered in the recipient's language; empty for none."),
  link: z
    .string()
    .startsWith("/")
    .describe("The web path a tap opens; `/notifications` when the notification has none."),
  tag: z
    .string()
    .min(1)
    .describe(
      "`<namespace>:<itemId>`, or the notification's id when it is about no item: a newer push of the same tag replaces the shown one.",
    ),
  action: z
    .enum(pushActions)
    .optional()
    .describe(
      'What the mobile app does besides showing it; none for a notification. `locate` is "locate now": the phone sends a fresh position (docs/location/decisions/0007-live-position-and-locate-now.md). An app that doesn\'t know it shows the push and does nothing else.',
    ),
});

export type PushPayload = z.infer<typeof pushPayloadSchema>;
