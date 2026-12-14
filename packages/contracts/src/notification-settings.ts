import { z } from "zod";
import { moduleKeySchema } from "./modules.ts";
import { defineRoute } from "./route.ts";

/** A time of day as `HH:MM`, 24-hour, such as `22:00`. */
export const TIME_OF_DAY_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const timeOfDaySchema = z
  .string()
  .regex(TIME_OF_DAY_PATTERN)
  .describe("A time of day as `HH:MM`, 24-hour, in the member's own time zone.");

const notificationTypeNameSchema = z
  .string()
  .min(1)
  .max(200)
  .describe(
    "The notification type: `<moduleKey>.<name>` for a module's, a name with no prefix for the platform's.",
  );

export const notificationTypeSettingSchema = z
  .strictObject({
    type: notificationTypeNameSchema,
    moduleKey: moduleKeySchema
      .nullable()
      .describe("The module it belongs to; null for the platform's, such as an admin alert."),
    namespace: z
      .string()
      .describe("The translation namespace its label is in: the module's key, or `notifications`."),
    labelKey: z
      .string()
      .min(1)
      .max(200)
      .describe("The translation key of the type's name on the settings page, in `namespace`."),
    inApp: z.boolean().describe("Whether it lands in the caller's in-app list."),
    push: z.boolean().describe("Whether it is pushed to the caller's devices."),
  })
  .describe("The caller's settings for one notification type.");

export type NotificationTypeSetting = z.infer<typeof notificationTypeSettingSchema>;

export const quietHoursSchema = z
  .strictObject({
    enabled: z.boolean().describe("Whether quiet hours are on; off by default."),
    from: timeOfDaySchema.describe("When quiet hours start, as `HH:MM` in the member's time zone."),
    to: timeOfDaySchema.describe(
      "When quiet hours end, as `HH:MM` in the member's time zone; before `from`, they cross midnight.",
    ),
  })
  .describe("The caller's quiet hours, during which nothing is pushed to them.");

export type QuietHours = z.infer<typeof quietHoursSchema>;

export const notificationSettingsSchema = z
  .strictObject({
    timeZone: z
      .string()
      .describe(
        "The caller's time zone, which quiet hours follow: their own, or the family's while they picked none.",
      ),
    quietHours: quietHoursSchema,
    types: z
      .array(notificationTypeSettingSchema)
      .describe(
        "Every notification type the caller may receive now: the platform's, admin alerts only for admins, and those of switched-on modules the caller's permission isn't none on.",
      ),
  })
  .describe("The caller's notification settings.");

export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const notificationTypeSettingChangeSchema = z
  .strictObject({
    inApp: z.boolean().describe("Whether it lands in the caller's in-app list."),
    push: z.boolean().describe("Whether it is pushed to the caller's devices."),
  })
  .describe("The caller's settings for the type.");

export type NotificationTypeSettingChange = z.infer<typeof notificationTypeSettingChangeSchema>;

/**
 * The caller's own notification settings (docs/notifications/spec.md#settings-and-quiet-hours):
 * in-app and push per type, and quiet hours.
 */
export const notificationSettingsRoutes = {
  getNotificationSettings: defineRoute({
    method: "get",
    path: "/api/v1/account/notification-settings",
    operationId: "getNotificationSettings",
    description:
      "Answers the caller's notification settings: their time zone, their quiet hours, and in-app and push for each type they may receive.",
    access: "member",
    responses: { 200: notificationSettingsSchema },
  }),
  setNotificationTypeSetting: defineRoute({
    method: "put",
    path: "/api/v1/account/notification-settings/types/:type",
    operationId: "setNotificationTypeSetting",
    description:
      "Switches in-app and push on or off for one notification type; answers the caller's settings now. A type that doesn't exist, or one the caller may not receive, is `notification-type-not-found`.",
    access: "member",
    request: {
      params: z.strictObject({ type: notificationTypeNameSchema }),
      body: notificationTypeSettingChangeSchema,
    },
    responses: { 200: notificationSettingsSchema },
  }),
  setQuietHours: defineRoute({
    method: "put",
    path: "/api/v1/account/notification-settings/quiet-hours",
    operationId: "setQuietHours",
    description:
      "Sets the caller's quiet hours; answers the caller's settings now. `from` and `to` the same time is `validation-failed`.",
    access: "member",
    request: { body: quietHoursSchema },
    responses: { 200: notificationSettingsSchema },
  }),
} as const;
