import { and, eq } from "drizzle-orm";
import type { Clock } from "../../clock.ts";
import type { Db } from "../../database/open.ts";
import { notificationQuietHours, notificationTypeSettings } from "../../database/schema.ts";

/**
 * In-app, push and email for one type; in-app and push on with email off is the default, which no
 * row stores.
 */
export interface TypeChannels {
  readonly inApp: boolean;
  readonly push: boolean;
  readonly email: boolean;
}

export const DEFAULT_TYPE_CHANNELS: TypeChannels = { inApp: true, push: true, email: false };

function isDefault(channels: TypeChannels): boolean {
  return (
    channels.inApp === DEFAULT_TYPE_CHANNELS.inApp &&
    channels.push === DEFAULT_TYPE_CHANNELS.push &&
    channels.email === DEFAULT_TYPE_CHANNELS.email
  );
}

/** A member's quiet hours, in minutes after midnight on their own wall clock. */
export interface StoredQuietHours {
  readonly enabled: boolean;
  readonly startMinute: number;
  readonly endMinute: number;
}

export interface NotificationSettingsStoreDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
}

/**
 * Members' notification settings per type and their quiet hours, read by primary key on every call
 * with no cache, so a change applies at the next delivery, in this process and a server command's.
 */
export class NotificationSettingsStore {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: NotificationSettingsStoreDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  /** The member's channels for the type; the default while they never changed it. */
  typeChannels(memberId: string, type: string): TypeChannels {
    const row = this.#db
      .select({
        inApp: notificationTypeSettings.inApp,
        push: notificationTypeSettings.push,
        email: notificationTypeSettings.email,
      })
      .from(notificationTypeSettings)
      .where(
        and(
          eq(notificationTypeSettings.familyId, this.#familyId),
          eq(notificationTypeSettings.memberId, memberId),
          eq(notificationTypeSettings.type, type),
        ),
      )
      .get();
    return row ?? DEFAULT_TYPE_CHANNELS;
  }

  /** Every type the member changed from the default, by type. */
  changedTypes(memberId: string): ReadonlyMap<string, TypeChannels> {
    const rows = this.#db
      .select({
        type: notificationTypeSettings.type,
        inApp: notificationTypeSettings.inApp,
        push: notificationTypeSettings.push,
        email: notificationTypeSettings.email,
      })
      .from(notificationTypeSettings)
      .where(
        and(
          eq(notificationTypeSettings.familyId, this.#familyId),
          eq(notificationTypeSettings.memberId, memberId),
        ),
      )
      .all();
    return new Map(rows.map(({ type, ...channels }) => [type, channels]));
  }

  /** Stores the member's channels for the type; the default deletes the row instead. */
  setTypeChannels(memberId: string, type: string, channels: TypeChannels): void {
    const key = and(
      eq(notificationTypeSettings.familyId, this.#familyId),
      eq(notificationTypeSettings.memberId, memberId),
      eq(notificationTypeSettings.type, type),
    );
    if (isDefault(channels)) {
      this.#db.delete(notificationTypeSettings).where(key).run();
      return;
    }
    const changedAt = this.#clock.now();
    this.#db
      .insert(notificationTypeSettings)
      .values({
        familyId: this.#familyId,
        memberId,
        type,
        inApp: channels.inApp,
        push: channels.push,
        email: channels.email,
        changedAt,
      })
      .onConflictDoUpdate({
        target: [
          notificationTypeSettings.familyId,
          notificationTypeSettings.memberId,
          notificationTypeSettings.type,
        ],
        set: { inApp: channels.inApp, push: channels.push, email: channels.email, changedAt },
      })
      .run();
  }

  /** The member's quiet hours; undefined while they never set them, which means off. */
  quietHours(memberId: string): StoredQuietHours | undefined {
    return this.#db
      .select({
        enabled: notificationQuietHours.enabled,
        startMinute: notificationQuietHours.startMinute,
        endMinute: notificationQuietHours.endMinute,
      })
      .from(notificationQuietHours)
      .where(
        and(
          eq(notificationQuietHours.familyId, this.#familyId),
          eq(notificationQuietHours.memberId, memberId),
        ),
      )
      .get();
  }

  /** Stores the member's quiet hours; the start and end must differ, as the table checks. */
  setQuietHours(memberId: string, quietHours: StoredQuietHours): void {
    const changedAt = this.#clock.now();
    this.#db
      .insert(notificationQuietHours)
      .values({ familyId: this.#familyId, memberId, ...quietHours, changedAt })
      .onConflictDoUpdate({
        target: [notificationQuietHours.familyId, notificationQuietHours.memberId],
        set: { ...quietHours, changedAt },
      })
      .run();
  }

  /** Deletes a removed member's settings and quiet hours, in the removal's transaction. */
  deleteForMember(tx: Db, familyId: string, memberId: string): void {
    tx.delete(notificationTypeSettings)
      .where(
        and(
          eq(notificationTypeSettings.familyId, familyId),
          eq(notificationTypeSettings.memberId, memberId),
        ),
      )
      .run();
    tx.delete(notificationQuietHours)
      .where(
        and(
          eq(notificationQuietHours.familyId, familyId),
          eq(notificationQuietHours.memberId, memberId),
        ),
      )
      .run();
  }
}
