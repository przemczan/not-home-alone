// The notifications platform (docs/notifications/spec.md), as the composition root wires it.
export { InAppChannel, type NotificationsChangedPublisher } from "./in-app-channel.ts";
export {
  allowEveryChannel,
  type DeliveredNotification,
  type NotificationChannel,
  type NotificationChannelKey,
  type NotificationGate,
  type NotificationGateQuestion,
} from "./notification-channel.ts";
export {
  createNotificationChannels,
  type NotificationChannelsDependencies,
  type NotificationChannelSet,
} from "./notification-channels.ts";
export { NotificationDelivery } from "./notification-delivery.ts";
export type {
  ModuleNotifications,
  NotificationParams,
  NotificationRecipient,
  NotificationRecipients,
  NotificationRequest,
  NotificationWithdrawal,
  NotificationsRead,
} from "./notification-recipients.ts";
export { NotificationStore } from "./notification-store.ts";
export {
  NotificationTypeRegistrationError,
  NotificationTypeRegistry,
  type RegisteredNotificationType,
} from "./notification-types.ts";
export {
  createNotificationsPlatform,
  NOTIFICATION_RETENTION_DAYS,
  type NotificationsPlatform,
  type NotificationsPlatformDependencies,
} from "./notifications-platform.ts";
export {
  REMINDER_CHECK_INTERVAL_MS,
  REMINDER_LATENESS_LIMIT_MS,
  ReminderTimer,
} from "./reminder-timer.ts";
export {
  ReminderRefusedError,
  ReminderStore,
  type ModuleReminders,
  type ReminderEntry,
  type ReminderReplacement,
  type ReminderScope,
} from "./reminders.ts";
export {
  EqualQuietHoursError,
  NotificationSettings,
  NotificationTypeNotFoundError,
  type QuietHoursChange,
} from "./settings/notification-settings.ts";
export { isWithinQuietHours } from "./settings/quiet-hours.ts";
export { SettingsGate } from "./settings/settings-gate.ts";
export { NotificationSettingsStore, type TypeChannels } from "./settings/settings-store.ts";
export {
  APP_PUSH_TTL_SECONDS,
  createWebPushPlatform,
  systemHostResolver,
  type ActiveSessionIds,
  type AppPushRequest,
  type HostResolver,
  type ModuleAppPush,
  type PushDelivery,
  type PushResult,
  type PushSender,
  type PushTarget,
  type ResolvedAddress,
  type WebPushPlatform,
} from "./web-push/index.ts";
