import {
  allowEveryChannel,
  type NotificationChannel,
  type NotificationGate,
} from "./notification-channel.ts";

/** The channels a delivery sends through, and the gate that asks each recipient's settings. */
export interface NotificationChannelSet {
  readonly gate: NotificationGate;
  /** Every channel, the in-app list first; the others, such as web push, after it. */
  channels(inApp: NotificationChannel): readonly NotificationChannel[];
}

/**
 * The one place a process's notification channels and gate are built: the server and the server
 * commands' own process both call it, so a command's alerts go out as the server's do. Web push and
 * members' notification settings plug in here.
 */
export function createNotificationChannels(): NotificationChannelSet {
  return { gate: allowEveryChannel, channels: (inApp) => [inApp] };
}
