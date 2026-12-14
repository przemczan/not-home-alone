import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { NotificationChannel, NotificationGate } from "./notification-channel.ts";
import { SettingsGate } from "./settings/settings-gate.ts";
import { NotificationSettingsStore } from "./settings/settings-store.ts";
import type { WebPushPlatform } from "./web-push/index.ts";

/** The channels a delivery sends through, and the gate that asks each recipient's settings. */
export interface NotificationChannelSet {
  readonly gate: NotificationGate;
  /** Members' settings per type and quiet hours, which the gate reads and their page changes. */
  readonly settings: NotificationSettingsStore;
  /** Every channel, the in-app list first; the others, such as web push, after it. */
  channels(inApp: NotificationChannel): readonly NotificationChannel[];
  /**
   * Deletes what the channels other than the in-app list and the settings hold of a removed member,
   * such as push subscriptions, settings and quiet hours, in the removal's transaction.
   */
  deleteMemberData(tx: Db, familyId: string, memberId: string): void;
}

export interface NotificationChannelsDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  readonly webPush: Pick<WebPushPlatform, "channel" | "deleteMemberData">;
}

/**
 * The one place a process's notification channels and gate are built: the server and the server
 * commands' own process both call it, so a command's alerts obey each member's settings and quiet
 * hours as the server's do.
 */
export function createNotificationChannels(
  dependencies: NotificationChannelsDependencies,
): NotificationChannelSet {
  const { db, familyId, clock, webPush } = dependencies;
  const settings = new NotificationSettingsStore({ db, familyId, clock });
  return {
    gate: new SettingsGate(settings),
    settings,
    channels: (inApp) => [inApp, webPush.channel],
    deleteMemberData: (tx, memberFamilyId, memberId) => {
      webPush.deleteMemberData(tx, memberFamilyId, memberId);
      settings.deleteForMember(tx, memberFamilyId, memberId);
    },
  };
}
