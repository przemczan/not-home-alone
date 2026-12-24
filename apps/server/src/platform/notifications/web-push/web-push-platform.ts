import type { Language } from "@nothomealone/translations";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../database/open.ts";
import type { HourlyChore } from "../../hourly-chores.ts";
import type { SessionEndedHook } from "../../http/caller.ts";
import type { RouteHandlers } from "../../http/routes.ts";
import type { Logger } from "../../logger.ts";
import type { NotificationRecipients } from "../notification-recipients.ts";
import { NotificationTextRenderer } from "../notification-text.ts";
import { SendQueue } from "../send-queue.ts";
import { AppPush } from "./app-push.ts";
import { systemHostResolver, type HostResolver } from "../../outgoing-requests/public-address.ts";
import type { PushSender } from "./push-sender.ts";
import { PushSubscriptions } from "./push-subscriptions.ts";
import { deriveVapidKeys } from "./vapid-keys.ts";
import { WebPushChannel } from "./web-push-channel.ts";
import { createWebPushHandlers } from "./web-push-routes.ts";
import { WebPushSender } from "./web-push-sender.ts";

export const PUSH_QUEUE_CONCURRENCY = 4;
export const PUSH_QUEUE_LIMIT = 1000;

/**
 * Every session's id, a port the composition root fills in from accounts, as the platform never
 * imports a module; a subscription whose session is none of them is an orphan.
 */
export interface ActiveSessionIds {
  list(): readonly string[];
}

export interface WebPushPlatformDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  /** The instance's secret key, which the VAPID key pair is derived from. */
  readonly secretKey: Uint8Array;
  /** The instance's origin, the VAPID subject. */
  readonly origin: string;
  /** The language a push is in when the member chose none. */
  readonly defaultLanguage: Language;
  /** Told when a session ends, which ends its subscription. */
  readonly sessionEnded: SessionEndedHook;
  readonly activeSessionIds: ActiveSessionIds;
  /** The members an app push reaches, in their language; read only at sending. */
  readonly recipients: Pick<NotificationRecipients, "find">;
  /** web-push's by default; tests pass a fake, which reaches no push service. */
  readonly sender?: PushSender;
  /**
   * Resolves the mobile app's push endpoints, when subscribing and in the default sender: the
   * system's by default; tests pass a fake, which reaches no DNS server.
   */
  readonly resolver?: HostResolver;
  readonly logger: Logger;
}

/**
 * Web push as the rest of the server uses it, to browsers and the mobile app
 * (docs/notifications/decisions/0005-web-push.md, 0008-mobile-app-push.md).
 */
export interface WebPushPlatform {
  readonly channel: WebPushChannel;
  /** Pushes to a member's mobile app outside the notification types, the modules' `appPush`. */
  readonly appPush: AppPush;
  readonly handlers: RouteHandlers;
  readonly subscriptions: PushSubscriptions;
  /** The hourly chore that deletes subscriptions whose session is gone. */
  readonly orphansChore: HourlyChore;
  /** Deletes a removed member's subscriptions, in the removal's transaction. */
  deleteMemberData(tx: Db, familyId: string, memberId: string): void;
  /** Settles once every queued push is sent, such as before a server command's process exits. */
  idle(): Promise<void>;
}

export function createWebPushPlatform(dependencies: WebPushPlatformDependencies): WebPushPlatform {
  const { db, familyId, clock, logger } = dependencies;
  const vapidKeys = deriveVapidKeys(dependencies.secretKey, dependencies.origin);
  const subscriptions = new PushSubscriptions({ db, familyId, clock });
  const queue = new SendQueue({
    name: "push",
    logger,
    concurrency: PUSH_QUEUE_CONCURRENCY,
    limit: PUSH_QUEUE_LIMIT,
  });
  const resolver = dependencies.resolver ?? systemHostResolver;
  dependencies.sessionEnded.onSessionEnded((sessionId) => {
    subscriptions.removeForSession(sessionId);
  });
  const sender = dependencies.sender ?? new WebPushSender(vapidKeys, { resolver });
  const texts = new NotificationTextRenderer(dependencies.defaultLanguage);
  return {
    channel: new WebPushChannel({ subscriptions, sender, texts, queue, clock, logger }),
    appPush: new AppPush({
      recipients: dependencies.recipients,
      subscriptions,
      sender,
      texts,
      queue,
      clock,
      logger,
    }),
    handlers: createWebPushHandlers({
      subscriptions,
      vapidPublicKey: vapidKeys.publicKey,
      resolver,
    }),
    subscriptions,
    orphansChore: {
      name: "orphaned push subscriptions",
      run: () => {
        const removed = subscriptions.removeOrphans(new Set(dependencies.activeSessionIds.list()));
        if (removed > 0) logger.info({ removed }, "Removed push subscriptions whose session ended");
      },
    },
    deleteMemberData: (tx, memberFamilyId, memberId) => {
      subscriptions.removeForMember(tx, memberFamilyId, memberId);
    },
    idle: () => queue.idle(),
  };
}
