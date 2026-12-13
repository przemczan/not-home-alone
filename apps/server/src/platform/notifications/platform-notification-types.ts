import type { ModuleNotificationType } from "../modules/module-definition.ts";

/** The namespace the platform's notification texts are in. */
export const PLATFORM_NOTIFICATION_NAMESPACE = "notifications";

/**
 * The platform's own notification types, which belong to no module and have no prefix, their texts
 * in the `notifications` namespace. Admin-only types are platform types.
 */
export const platformNotificationTypes: readonly ModuleNotificationType[] = [];
