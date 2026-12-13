import { z } from "zod";
import { moduleKeySchema } from "./modules.ts";
import { defineRoute, noContent } from "./route.ts";

/** How many notifications a page holds. */
export const NOTIFICATIONS_PAGE_SIZE = 30;

const notificationIdSchema = z.uuid().describe("The notification's id.");

const translationKeySchema = z.string().min(1).max(200);

/**
 * One notification, as translation keys and their params, never rendered text
 * (docs/notifications/decisions/0004-delivery-as-built.md): each reader sees it in their own
 * language.
 */
export const notificationSchema = z
  .strictObject({
    id: notificationIdSchema,
    type: z
      .string()
      .describe(
        "The notification's type: `<moduleKey>.<name>` for a module's, a name with no prefix for the platform's.",
      ),
    moduleKey: moduleKeySchema
      .nullable()
      .describe("The module it belongs to; null for the platform's."),
    itemId: z.string().nullable().describe("The module's item it is about, when it is about one."),
    namespace: z
      .string()
      .describe("The translation namespace its keys are in: the module's key, or `notifications`."),
    titleKey: translationKeySchema.describe("The title's translation key, in `namespace`."),
    bodyKey: translationKeySchema
      .nullable()
      .describe("The body's translation key, in `namespace`; null for a title alone."),
    params: z
      .record(z.string(), z.union([z.string(), z.number()]))
      .describe("The values the title and body put in their placeholders."),
    link: z
      .string()
      .startsWith("/")
      .nullable()
      .describe("The app's path that opens what it is about; null for none."),
    createdAt: z.iso.datetime().describe("When it was sent."),
    readAt: z.iso.datetime().nullable().describe("When the member read it; null while unread."),
  })
  .describe("A notification the caller received.");

export type Notification = z.infer<typeof notificationSchema>;

const notificationPageSchema = z
  .strictObject({
    notifications: z.array(notificationSchema).describe("The notifications, newest first."),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next, older page; null when this is the last."),
  })
  .describe("A page of the caller's notifications, newest first.");

export type NotificationPage = z.infer<typeof notificationPageSchema>;

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");

/** The caller's in-app notifications (docs/notifications/spec.md#in-the-app). */
export const notificationsRoutes = {
  listNotifications: defineRoute({
    method: "get",
    path: "/api/v1/notifications",
    operationId: "listNotifications",
    description:
      "Lists the caller's notifications, newest first, a page at a time. Notifications of a module that is switched off, or that the caller has permission none on, are left out until that changes.",
    access: "member",
    request: {
      query: z.strictObject({ cursor: cursorSchema.optional() }).describe("Which page."),
    },
    responses: { 200: notificationPageSchema },
  }),
  countUnreadNotifications: defineRoute({
    method: "get",
    path: "/api/v1/notifications/unread-count",
    operationId: "countUnreadNotifications",
    description: "Counts the caller's unread notifications, leaving out those the list leaves out.",
    access: "member",
    responses: {
      200: z
        .strictObject({
          count: z.number().int().nonnegative().describe("How many are unread."),
        })
        .describe("The caller's unread notifications."),
    },
  }),
  markNotificationRead: defineRoute({
    method: "put",
    path: "/api/v1/notifications/:notificationId/read",
    operationId: "markNotificationRead",
    description:
      "Marks one of the caller's notifications read; one already read stays as it was. Another member's notification is `not-found`.",
    access: "member",
    request: { params: z.strictObject({ notificationId: notificationIdSchema }) },
    responses: { 204: noContent("The notification is read.") },
  }),
  markAllNotificationsRead: defineRoute({
    method: "put",
    path: "/api/v1/notifications/read",
    operationId: "markAllNotificationsRead",
    description:
      "Marks every unread notification of the caller sent at or before `until` read, so one that arrives meanwhile isn't marked read unseen. Those the list leaves out stay unread.",
    access: "member",
    request: {
      body: z
        .strictObject({
          until: z.iso
            .datetime()
            .describe("The newest notification's `createdAt` the caller has shown."),
        })
        .describe("Up to which notification to mark read."),
    },
    responses: { 204: noContent("The notifications are read.") },
  }),
} as const;
