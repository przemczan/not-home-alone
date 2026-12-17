import type { Permission } from "@nothomealone/contracts";
import { asc } from "drizzle-orm";
import type { Database } from "../platform/database/open.ts";
import { reminders } from "../platform/database/schema.ts";
import { ensureInstanceFamily } from "../platform/family.ts";
import type { Logger } from "../platform/logger.ts";
import type { ModuleAccess } from "../platform/live-updates/audience-filter.ts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
} from "../platform/modules/module-definition.ts";
import { ModuleRegistry } from "../platform/modules/module-registry.ts";
import {
  allowEveryChannel,
  type DeliveredNotification,
  type NotificationChannel,
} from "../platform/notifications/notification-channel.ts";
import type { NotificationRecipient } from "../platform/notifications/notification-recipients.ts";
import { NotificationSettingsStore } from "../platform/notifications/settings/settings-store.ts";
import {
  createNotificationsPlatform,
  type NotificationsPlatform,
} from "../platform/notifications/notifications-platform.ts";
import type { ReminderEntry, StoredReminder } from "../platform/notifications/reminders.ts";
import { FakeClock } from "./fake-clock.ts";
import { migratedDatabase, silentLogger } from "./test-app.ts";

/**
 * The test module, whose notes the platform's reminder tests drive directly. Tasks and Calendar
 * store their own reminders and declare their own `nextReminders` and `itemVisibleTo`, tested in
 * their modules.
 */
export const NOTES = "test-notes";
export const NOTE_REMINDER = `${NOTES}.note-reminder`;
export const NOTE_ADDED = `${NOTES}.note-added`;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const parent = recipient("parent-1", "parent");
export const child = recipient("child-1", "child");

function recipient(memberId: string, role: NotificationRecipient["role"]): NotificationRecipient {
  return {
    memberId,
    role,
    isAdmin: false,
    language: "en",
    disabled: false,
    timeZone: "UTC",
    email: null,
  };
}

/**
 * The test module's notes: a note made private or deleted is hidden from everyone, and a daily
 * note repeats at 09:00 UTC, reminded at each of its offsets before.
 */
export class TestNotes {
  /** Notes made private or deleted. */
  readonly hidden = new Set<string>();
  /** Daily notes, by id, with how many minutes before 09:00 UTC each of a day's reminders is. */
  readonly daily = new Map<string, readonly number[]>();
  /** Every `after` the module was asked for a next occurrence with, in order. */
  readonly askedAfter: Date[] = [];

  nextReminders(itemId: string, memberId: string, after: Date): readonly ReminderEntry[] {
    this.askedAfter.push(after);
    const offsets = this.daily.get(itemId);
    if (offsets === undefined || this.hidden.has(itemId)) return [];
    const earliestOffset = Math.max(...offsets) * MINUTE_MS;
    let occurrence = startOfDay(after) + 9 * 60 * MINUTE_MS;
    while (occurrence - earliestOffset <= after.getTime()) occurrence += DAY_MS;
    return offsets.map((offset) => ({
      memberId,
      type: NOTE_REMINDER,
      moment: new Date(occurrence - offset * MINUTE_MS),
      link: `/notes/${itemId}`,
    }));
  }
}

function startOfDay(moment: Date): number {
  return Math.floor(moment.getTime() / DAY_MS) * DAY_MS;
}

/** The test module's state of switches and permissions, as the live-updates filter reads it. */
export class FakeModuleAccess implements ModuleAccess {
  on = true;
  readonly permissions = new Map<string, Permission>();

  isOn(moduleKey: string): boolean {
    return moduleKey === NOTES && this.on;
  }

  permissionFor(member: { readonly memberId: string }, moduleKey: string): Permission {
    if (moduleKey !== NOTES) throw new Error(`Asked of another module, ${moduleKey}`);
    return this.permissions.get(member.memberId) ?? "edit";
  }
}

/** A channel that keeps what it is sent. */
export class RecordingChannel implements NotificationChannel {
  readonly key = "in-app";
  readonly sent: DeliveredNotification[] = [];

  send(batch: readonly DeliveredNotification[]): void {
    this.sent.push(...batch);
  }
}

function testNotesModule(notes: TestNotes): ModuleDefinition {
  const noteReminderType: ModuleNotificationType = {
    name: "note-reminder",
    titleKey: "notifications.noteReminder.title",
    audience: "members",
    itemVisibleTo: (itemId) => !notes.hidden.has(itemId),
    nextReminders: ({ itemId, memberId, after }) => notes.nextReminders(itemId, memberId, after),
  };
  const noteAddedType: ModuleNotificationType = {
    name: "note-added",
    titleKey: "notifications.noteAdded.title",
    audience: "members",
  };
  return {
    key: NOTES,
    nameKey: "name",
    roleDefaults: { parent: "edit", child: "edit" },
    routes: [],
    eventTypes: [],
    memberRemoved: () => noFilesToRemove,
    deleteData: () => noFilesToRemove,
    notificationTypes: [noteReminderType, noteAddedType],
  };
}

export interface ReminderSetup {
  readonly database: Database;
  readonly familyId: string;
  readonly clock: FakeClock;
  readonly notes: TestNotes;
  readonly access: FakeModuleAccess;
  readonly channel: RecordingChannel;
  readonly registry: ModuleRegistry;
  readonly notifications: NotificationsPlatform;
  /** Replaces a note's reminders through the port, in a transaction of its own. */
  replace(itemId: string, entries: readonly ReminderEntry[], memberIds?: readonly string[]): void;
  /** Every stored reminder, earliest first. */
  rows(): readonly StoredReminder[];
}

/** The notifications platform on a migrated database, with the test module and a recording channel. */
export function reminderSetup(options: { readonly logger?: Logger } = {}): ReminderSetup {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const notes = new TestNotes();
  const access = new FakeModuleAccess();
  const channel = new RecordingChannel();
  const registry = new ModuleRegistry([testNotesModule(notes)]);
  const notifications = createNotificationsPlatform({
    db: database.db,
    familyId,
    clock,
    registry,
    moduleAccess: access,
    recipients: {
      find: (memberIds) => [parent, child].filter((member) => memberIds.includes(member.memberId)),
      admins: () => [],
    },
    publishChanged: () => undefined,
    logger: options.logger ?? silentLogger,
    channels: {
      gate: allowEveryChannel,
      settings: new NotificationSettingsStore({ db: database.db, familyId, clock }),
      channels: () => [channel],
      emailAvailable: () => false,
      deleteMemberData: () => undefined,
      idle: async () => Promise.resolve(),
    },
  });
  return {
    database,
    familyId,
    clock,
    notes,
    access,
    channel,
    registry,
    notifications,
    replace(itemId, entries, memberIds) {
      database.db.transaction((tx) => {
        notifications.reminders.replaceForItem(tx, {
          moduleKey: NOTES,
          itemId,
          reminders: entries,
          ...(memberIds === undefined ? {} : { memberIds }),
        });
      });
    },
    rows: () =>
      database.db.select().from(reminders).orderBy(asc(reminders.moment), asc(reminders.id)).all(),
  };
}

/** A note reminder for the member, `minutes` from the clock's now (negative for the past). */
export function noteReminder(
  setup: Pick<ReminderSetup, "clock">,
  memberId: string,
  minutes: number,
): ReminderEntry {
  return {
    memberId,
    type: NOTE_REMINDER,
    moment: new Date(setup.clock.now().getTime() + minutes * MINUTE_MS),
  };
}
