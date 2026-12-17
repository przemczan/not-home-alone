import type { RegisteredNotificationType } from "./notification-types.ts";
import type { NotificationParams, NotificationRecipient } from "./notification-recipients.ts";

/** The channels the platform knows by name; another, such as the native app's push, adds its own. */
export type NotificationChannelKey = "in-app" | "web-push" | "email" | (string & {});

/** One recipient's notification, as every channel gets it. */
export interface DeliveredNotification {
  /** A random UUID, the same in every channel, so a push can open the in-app row. */
  readonly id: string;
  readonly familyId: string;
  readonly recipient: NotificationRecipient;
  readonly type: RegisteredNotificationType;
  readonly itemId: string | null;
  readonly params: NotificationParams;
  /** The body text the request chose instead of its type's own, if any. */
  readonly bodyKey?: string;
  readonly link: string | null;
  readonly createdAt: Date;
}

/**
 * A way a notification reaches a member, such as the in-app list or web push. It gets the batch of
 * one delivery, only the recipients its gate allowed. A channel that throws is logged and never
 * stops the others.
 */
export interface NotificationChannel {
  readonly key: NotificationChannelKey;
  send(batch: readonly DeliveredNotification[]): void | Promise<void>;
}

/** What the gate is asked for each recipient and channel of a delivery. */
export interface NotificationGateQuestion {
  readonly recipient: NotificationRecipient;
  readonly type: RegisteredNotificationType;
  readonly channel: NotificationChannelKey;
  readonly at: Date;
}

/** Whether a notification goes through a channel to a member, such as by their settings or quiet hours. */
export interface NotificationGate {
  allows(question: NotificationGateQuestion): boolean;
}

/** The gate until members have notification settings: every channel, always. */
export const allowEveryChannel: NotificationGate = { allows: () => true };

/** The body text the notification shows: the one its request chose, else its type's; null for none. */
export function bodyKeyOf(notification: DeliveredNotification): string | null {
  return notification.bodyKey ?? notification.type.declaration.bodyKey ?? null;
}
