import type { Language } from "@nothomealone/translations";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { Email } from "../email/index.ts";
import type { Logger } from "../logger.ts";
import { EmailChannel } from "./email/email-channel.ts";
import type { NotificationChannel, NotificationGate } from "./notification-channel.ts";
import { NotificationTextRenderer } from "./notification-text.ts";
import { SendQueue } from "./send-queue.ts";
import { SettingsGate } from "./settings/settings-gate.ts";
import { NotificationSettingsStore } from "./settings/settings-store.ts";
import type { WebPushPlatform } from "./web-push/index.ts";

export const EMAIL_QUEUE_CONCURRENCY = 2;
export const EMAIL_QUEUE_LIMIT = 500;

/** The channels a delivery sends through, and the gate that asks each recipient's settings. */
export interface NotificationChannelSet {
  readonly gate: NotificationGate;
  /** Members' settings per type and quiet hours, which the gate reads and their page changes. */
  readonly settings: NotificationSettingsStore;
  /** Every channel, the in-app list first; the others, web push and email, after it. */
  channels(inApp: NotificationChannel): readonly NotificationChannel[];
  /** Whether a mail server is set, so notifications can be emailed at all; read at each call. */
  emailAvailable(): boolean;
  /**
   * Deletes what the channels other than the in-app list and the settings hold of a removed member,
   * such as push subscriptions, settings and quiet hours, in the removal's transaction.
   */
  deleteMemberData(tx: Db, familyId: string, memberId: string): void;
  /** Settles once every queued push and email is sent, such as before a server command's process exits. */
  idle(): Promise<void>;
}

export interface NotificationChannelsDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  readonly webPush: Pick<WebPushPlatform, "channel" | "deleteMemberData" | "idle">;
  /** The platform's mail sender and shared layout (docs/architecture/decisions/0020-email.md). */
  readonly email: Email;
  /** The language an email is in when the member chose none. */
  readonly defaultLanguage: Language;
  readonly logger: Logger;
}

/**
 * The one place a process's notification channels and gate are built: the server and the server
 * commands' own process both call it, so a command's alerts obey each member's settings and quiet
 * hours as the server's do.
 */
export function createNotificationChannels(
  dependencies: NotificationChannelsDependencies,
): NotificationChannelSet {
  const { db, familyId, clock, webPush, email, logger } = dependencies;
  const settings = new NotificationSettingsStore({ db, familyId, clock });
  const emailQueue = new SendQueue({
    name: "email",
    logger,
    concurrency: EMAIL_QUEUE_CONCURRENCY,
    limit: EMAIL_QUEUE_LIMIT,
  });
  const emailChannel = new EmailChannel({
    email,
    texts: new NotificationTextRenderer(dependencies.defaultLanguage),
    queue: emailQueue,
    logger,
  });
  return {
    gate: new SettingsGate(settings),
    settings,
    channels: (inApp) => [inApp, webPush.channel, emailChannel],
    emailAvailable: () => email.sender.isSet(),
    deleteMemberData: (tx, memberFamilyId, memberId) => {
      webPush.deleteMemberData(tx, memberFamilyId, memberId);
      settings.deleteForMember(tx, memberFamilyId, memberId);
    },
    idle: async () => {
      await Promise.all([webPush.idle(), emailQueue.idle()]);
    },
  };
}
