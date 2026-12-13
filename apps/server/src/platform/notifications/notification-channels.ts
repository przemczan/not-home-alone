import type { Db } from "../database/open.ts";
import {
  allowEveryChannel,
  type NotificationChannel,
  type NotificationGate,
} from "./notification-channel.ts";
import type { WebPushPlatform } from "./web-push/index.ts";

/** The channels a delivery sends through, and the gate that asks each recipient's settings. */
export interface NotificationChannelSet {
  readonly gate: NotificationGate;
  /** Every channel, the in-app list first; the others, such as web push, after it. */
  channels(inApp: NotificationChannel): readonly NotificationChannel[];
  /**
   * Deletes what the channels other than the in-app list hold of a removed member, such as push
   * subscriptions, in the removal's transaction.
   */
  deleteMemberData(tx: Db, familyId: string, memberId: string): void;
}

export interface NotificationChannelsDependencies {
  readonly webPush: Pick<WebPushPlatform, "channel" | "deleteMemberData">;
}

/**
 * The one place a process's notification channels and gate are built: the server and the server
 * commands' own process both call it, so a command's alerts go out as the server's do. Members'
 * notification settings plug in here.
 */
export function createNotificationChannels(
  dependencies: NotificationChannelsDependencies,
): NotificationChannelSet {
  const { webPush } = dependencies;
  return {
    gate: allowEveryChannel,
    channels: (inApp) => [inApp, webPush.channel],
    deleteMemberData: (tx, familyId, memberId) => {
      webPush.deleteMemberData(tx, familyId, memberId);
    },
  };
}
