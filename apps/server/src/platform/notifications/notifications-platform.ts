import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { RouteHandlers } from "../http/routes.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import type { Logger } from "../logger.ts";
import type { ModuleRegistry } from "../modules/module-registry.ts";
import { InAppChannel, type NotificationsChangedPublisher } from "./in-app-channel.ts";
import type { NotificationChannelSet } from "./notification-channels.ts";
import { NotificationDelivery } from "./notification-delivery.ts";
import type { ModuleNotifications, NotificationRecipients } from "./notification-recipients.ts";
import { createNotificationHandlers } from "./notification-routes.ts";
import { NotificationStore } from "./notification-store.ts";
import { NotificationTypeRegistry } from "./notification-types.ts";
import { platformNotificationTypes } from "./platform-notification-types.ts";
import { ReminderTimer } from "./reminder-timer.ts";
import { createModuleReminders, ReminderStore, type ModuleReminders } from "./reminders.ts";
import { NotificationSettings } from "./settings/notification-settings.ts";
import { createNotificationSettingsHandlers } from "./settings/settings-routes.ts";

/** How long a notification is kept, read or not (docs/notifications/decisions/0004-delivery-as-built.md). */
export const NOTIFICATION_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface NotificationsPlatformDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  /** The modules, whose notification types join the platform's. */
  readonly registry: ModuleRegistry;
  readonly moduleAccess: ModuleAccess;
  readonly recipients: NotificationRecipients;
  readonly publishChanged: NotificationsChangedPublisher;
  readonly logger: Logger;
  /** The channels, the gate and members' settings, as `createNotificationChannels` builds them. */
  readonly channels: NotificationChannelSet;
}

/** The notifications as the rest of the server uses them. */
export interface NotificationsPlatform {
  readonly types: NotificationTypeRegistry;
  readonly delivery: NotificationDelivery;
  /** The port each module's composition root gets. */
  readonly modulePort: ModuleNotifications;
  readonly handlers: RouteHandlers;
  readonly store: NotificationStore;
  /** The reminders port each module's composition root gets. */
  readonly reminders: ModuleReminders;
  /** The one reminder timer, which the server starts once it is built and stops on close. */
  readonly reminderTimer: ReminderTimer;
  /**
   * Deletes a removed member's notifications, reminders, settings and what the other channels hold,
   * such as push subscriptions, in the removal's transaction.
   */
  deleteMemberData(tx: Db, familyId: string, memberId: string): void;
  /** Deletes a module's notifications and reminders, in the transaction that deletes its data. */
  deleteForModule(tx: Db, familyId: string, moduleKey: string): void;
  /** Deletes the notifications past the retention; answers how many. */
  pruneOld(): number;
}

/**
 * Builds the notifications platform (docs/notifications/spec.md): checks every declared type, so
 * the server refuses to start on a bad one, and wires delivery to its channels.
 */
export function createNotificationsPlatform(
  dependencies: NotificationsPlatformDependencies,
): NotificationsPlatform {
  const { db, familyId, clock, registry, moduleAccess, publishChanged } = dependencies;
  const types = new NotificationTypeRegistry(registry.all(), platformNotificationTypes);
  const store = new NotificationStore({ db, familyId });
  const inApp = new InAppChannel(store, publishChanged);
  const delivery = new NotificationDelivery({
    familyId,
    clock,
    types,
    moduleAccess,
    recipients: dependencies.recipients,
    gate: dependencies.channels.gate,
    channels: dependencies.channels.channels(inApp),
    logger: dependencies.logger,
  });
  const settings = new NotificationSettings({
    store: dependencies.channels.settings,
    types,
    moduleAccess,
    emailAvailable: () => dependencies.channels.emailAvailable(),
  });
  const reminderStore = new ReminderStore({ db, familyId, clock });
  const reminderTimer = new ReminderTimer({
    db,
    familyId,
    store: reminderStore,
    types,
    delivery,
    clock,
    logger: dependencies.logger,
  });
  return {
    types,
    delivery,
    modulePort: {
      notify: (request) => delivery.deliver(request),
      withdraw: (withdrawal) => {
        const memberIds = store.withdraw(withdrawal);
        if (memberIds.length > 0) publishChanged(memberIds);
      },
      markRead: ({ moduleKey, itemIds, memberId }) => {
        const changed = store.markItemsRead(memberId, moduleKey, itemIds, clock.now());
        if (changed > 0) publishChanged([memberId]);
      },
    },
    handlers: {
      ...createNotificationHandlers({
        store,
        moduleKeys: () => registry.all().map((module) => module.key),
        moduleAccess,
        publishChanged,
        clock,
      }),
      ...createNotificationSettingsHandlers({ settings, recipients: dependencies.recipients }),
    },
    store,
    reminders: createModuleReminders(reminderStore, types, reminderTimer),
    reminderTimer,
    deleteMemberData: (tx, memberFamilyId, memberId) => {
      store.deleteForMember(tx, memberFamilyId, memberId);
      reminderStore.deleteForMember(tx, memberFamilyId, memberId);
      dependencies.channels.deleteMemberData(tx, memberFamilyId, memberId);
    },
    deleteForModule: (tx, moduleFamilyId, moduleKey) => {
      store.deleteForModule(tx, moduleFamilyId, moduleKey);
      reminderStore.deleteForModule(tx, moduleFamilyId, moduleKey);
    },
    pruneOld: () =>
      store.pruneOlderThan(new Date(clock.now().getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS)),
  };
}
