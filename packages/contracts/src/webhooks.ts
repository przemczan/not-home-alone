import { z } from "zod";
import { memberIdSchema } from "./accounts.ts";
import { defineRoute, noContent } from "./route.ts";

export const WEBHOOKS_MODULE_KEY = "webhooks";

/** The most webhooks a family may have (docs/integrations/webhooks.md#making-one). */
export const MAX_WEBHOOKS = 10;
export const WEBHOOK_NAME_MAX_LENGTH = 60;
export const WEBHOOK_ADDRESS_MAX_LENGTH = 2000;

/** The type of the event **Send a test** sends, which is no module's. */
export const WEBHOOK_TEST_EVENT_TYPE = "webhooks.test";

/** What an admin chooses, in the order the screen shows it. */
export const webhookEventChoices = [
  "task-added",
  "task-done",
  "chore-approval",
  "calendar-event-added",
  "calendar-event-changed",
  "calendar-event-deleted",
  "shopping-item-added",
  "shopping-item-bought",
  "someone-arrives-at-a-place",
  "someone-leaves-a-place",
] as const;
export type WebhookEventChoice = (typeof webhookEventChoices)[number];

export const webhookEventChoiceSchema = z
  .enum(webhookEventChoices)
  .describe("Events an admin can choose for a webhook.");

/** The choices that tell which ticked places members are at, which each member allows. */
export const placeWebhookEvents: readonly WebhookEventChoice[] = [
  "someone-arrives-at-a-place",
  "someone-leaves-a-place",
];

/** Choices no webhook can have any more, which old entries of the audit log still show. */
export const endedWebhookEventChoices = [
  "someone-gets-home-or-leaves",
  "everyone-is-out",
  "first-one-is-back",
] as const;

/** Why the server switched a webhook off by itself: 410 Gone, or failing for too long. */
export const webhookEndReasons = ["gone", "failing"] as const;
export type WebhookEndReason = (typeof webhookEndReasons)[number];

export const webhookStates = ["working", "failing", "switched-off"] as const;

const webhookIdSchema = z.string().describe("The webhook's id.");

const fields = {
  name: z.string().trim().min(1).max(WEBHOOK_NAME_MAX_LENGTH).describe("The webhook's name."),
  address: z
    .url({ protocol: /^https?$/ })
    .max(WEBHOOK_ADDRESS_MAX_LENGTH)
    .describe("Where the events are sent: `https://`, or `http://` only in the home network."),
  inHomeNetwork: z
    .boolean()
    .describe("Whether the address is in the home network, the only place it may then lead to."),
  events: z.array(webhookEventChoiceSchema).min(1).describe("The events it is sent."),
};

export const webhookSchema = z
  .strictObject({
    id: webhookIdSchema,
    ...fields,
    name: z.string().describe("The webhook's name."),
    events: z
      .array(webhookEventChoiceSchema)
      .describe(
        "The events it is sent. Empty only when it was made for events that have ended, until an admin chooses others.",
      ),
    address: z.string().describe("Where the events are sent."),
    madeBy: memberIdSchema.describe("The admin who made it."),
    createdAt: z.iso.datetime().describe("When it was made."),
    state: z
      .enum(webhookStates)
      .describe("Working, failing since `failingSince`, or switched off and sent nothing."),
    failingSince: z.iso
      .datetime()
      .nullable()
      .describe("The first failure since something was last delivered; null when none."),
    switchedOffBecause: z
      .enum(["admin", ...webhookEndReasons])
      .nullable()
      .describe(
        "Why it is off: an admin switched it off, the address answered 410 Gone, or it failed for 5 days; null while it is on.",
      ),
    setUpAgain: z
      .boolean()
      .optional()
      .describe(
        "Whether events it was sent have ended, until an admin saves its events or says it is fine; left out by an older server.",
      ),
  })
  .describe("A webhook; never its signing secret.");
export type Webhook = z.infer<typeof webhookSchema>;

const secretSchema = z
  .string()
  .describe("The signing secret, `whsec_` and base64, in the Standard Webhooks form; shown once.");

const webhookWithSecretSchema = z
  .strictObject({ webhook: webhookSchema, secret: secretSchema })
  .describe("The webhook with its signing secret, which no other answer holds.");

export const webhookFailures = [
  "address-not-allowed",
  "unreachable",
  "timed-out",
  "secret-unreadable",
] as const;
export type WebhookFailure = (typeof webhookFailures)[number];

const answerFields = {
  status: z.int().nullable().describe("The HTTP status last answered; null when nothing answered."),
  failure: z
    .enum(webhookFailures)
    .nullable()
    .describe(
      "Why nothing answered the last try; null when something did, or before a try. `secret-unreadable`: nothing was sent, as the server can't read the signing secret, which a new one mends.",
    ),
};

export const webhookTestResultSchema = z
  .strictObject({
    delivered: z.boolean().describe("Whether a 2xx was answered in time."),
    ...answerFields,
  })
  .describe("How the test went.");
export type WebhookTestResult = z.infer<typeof webhookTestResultSchema>;

export const webhookDeliveryStates = ["waiting", "delivered", "given-up"] as const;

export const webhookDeliverySchema = z
  .strictObject({
    id: z.string().describe("The delivery's id."),
    eventType: z.string().describe("The event's type, such as `tasks.task-done`."),
    createdAt: z.iso.datetime().describe("When the event happened."),
    state: z.enum(webhookDeliveryStates).describe("Waiting for a try, delivered or given up."),
    tries: z.int().min(0).describe("How many times it was tried."),
    ...answerFields,
    lastTriedAt: z.iso.datetime().nullable().describe("When it was last tried; null for never."),
    nextTryAt: z.iso
      .datetime()
      .nullable()
      .describe("When it is tried next; null once delivered or given up."),
  })
  .describe("One event sent to the webhook.");
export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>;

const paramsSchema = z.strictObject({ webhookId: webhookIdSchema.max(64) });

/** Managing the family's webhooks (docs/integrations/webhooks.md): an admin's. */
export const webhooksRoutes = {
  listWebhooks: defineRoute({
    method: "get",
    path: "/api/v1/webhooks",
    operationId: "listWebhooks",
    description: "Lists the family's webhooks with how each is doing. Admins only.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    responses: {
      200: z
        .strictObject({ webhooks: z.array(webhookSchema).describe("Oldest made first.") })
        .describe("The family's webhooks."),
    },
  }),
  createWebhook: defineRoute({
    method: "post",
    path: "/api/v1/webhooks",
    operationId: "createWebhook",
    description:
      "Makes a webhook and answers its signing secret, once. An `http://` address outside the home network is `webhook-address-not-allowed`; past the most a family may have it is `too-many-webhooks`. Admins only, with a recent sign-in.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    recentSignIn: true,
    request: { body: z.strictObject(fields).describe("The webhook to make.") },
    responses: { 201: webhookWithSecretSchema },
  }),
  changeWebhook: defineRoute({
    method: "patch",
    path: "/api/v1/webhooks/:webhookId",
    operationId: "changeWebhook",
    description:
      "Changes a webhook, or switches it on or off. Switched off, what waits is dropped; switched on again, it starts with new events. Admins only, with a recent sign-in.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    recentSignIn: true,
    request: {
      params: paramsSchema,
      body: z
        .strictObject({
          name: fields.name.optional(),
          address: fields.address.optional(),
          inHomeNetwork: fields.inHomeNetwork.optional(),
          events: fields.events.optional(),
          on: z.boolean().optional().describe("Whether it is sent events."),
          setUpAgain: z
            .literal(false)
            .optional()
            .describe("Says the webhook is fine as it is; giving `events` says so too."),
        })
        .describe("What to change; what is left out stays."),
    },
    responses: { 200: webhookSchema },
  }),
  endWebhook: defineRoute({
    method: "delete",
    path: "/api/v1/webhooks/:webhookId",
    operationId: "endWebhook",
    description:
      "Ends a webhook for good and drops what waits for it. Admins only, with a recent sign-in.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    recentSignIn: true,
    request: { params: paramsSchema },
    responses: { 204: noContent("The webhook has ended.") },
  }),
  replaceWebhookSecret: defineRoute({
    method: "post",
    path: "/api/v1/webhooks/:webhookId/secret",
    operationId: "replaceWebhookSecret",
    description:
      "Gives a webhook a new signing secret, answered once. For a day each request is signed with both the old and the new. Admins only, with a recent sign-in.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    recentSignIn: true,
    request: { params: paramsSchema },
    responses: { 200: webhookWithSecretSchema },
  }),
  testWebhook: defineRoute({
    method: "post",
    path: "/api/v1/webhooks/:webhookId/test",
    operationId: "testWebhook",
    description:
      "Sends a `webhooks.test` event once, now, and answers how it went; it changes nothing about how the webhook is doing. Admins only, with a recent sign-in.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    recentSignIn: true,
    request: { params: paramsSchema },
    responses: { 200: webhookTestResultSchema },
  }),
  listWebhookDeliveries: defineRoute({
    method: "get",
    path: "/api/v1/webhooks/:webhookId/deliveries",
    operationId: "listWebhookDeliveries",
    description: "Lists a webhook's last 50 deliveries, tests included. Admins only.",
    module: WEBHOOKS_MODULE_KEY,
    access: "admin",
    request: { params: paramsSchema },
    responses: {
      200: z
        .strictObject({
          deliveries: z.array(webhookDeliverySchema).describe("The newest event first."),
        })
        .describe("The webhook's last deliveries."),
    },
  }),
} as const;
