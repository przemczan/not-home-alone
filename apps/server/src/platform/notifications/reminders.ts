import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, min, notInArray, lte, type SQL } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { reminders } from "../database/schema.ts";
import { isAppPath } from "./notification-delivery.ts";
import type { NotificationParams } from "./notification-recipients.ts";
import type { NotificationTypeRegistry, RegisteredNotificationType } from "./notification-types.ts";

/** How many due reminders the timer reads at a time. */
export const REMINDER_BATCH_SIZE = 200;

/** One reminder of an item, as a module stores it (docs/notifications/spec.md#reminders). */
export interface ReminderEntry {
  readonly memberId: string;
  /** The full notification type, `<moduleKey>.<name>`, of the module the item belongs to. */
  readonly type: string;
  /** When to remind, an instant in UTC. */
  readonly moment: Date;
  readonly params?: NotificationParams;
  /** The app's path the notification opens, starting with `/`. */
  readonly link?: string;
}

/** Which of an item's reminders a write is about: every member's, or only these members'. */
export interface ReminderScope {
  readonly moduleKey: string;
  readonly itemId: string;
  /** Only these members' reminders; every member's when left out. */
  readonly memberIds?: readonly string[];
}

export interface ReminderReplacement extends ReminderScope {
  /** The item's reminders from now on, each of a member in the scope; none removes them all. */
  readonly reminders: readonly ReminderEntry[];
}

/**
 * The reminders port the platform gives each module's composition root. Each write goes through
 * the module's own transaction, so the reminders roll back with the change they belong to.
 */
export interface ModuleReminders {
  /** Deletes the item's reminders in the scope, then stores the new ones. */
  replaceForItem(tx: Db, replacement: ReminderReplacement): void;
  /** Deletes the item's reminders in the scope, such as when the item is deleted. */
  removeForItem(tx: Db, scope: ReminderScope): void;
}

/** Thrown for a reminder a module may not store, as a bug of the module. */
export class ReminderRefusedError extends Error {
  override readonly name = "ReminderRefusedError";
}

/** A stored reminder, as the timer reads it. */
export type StoredReminder = typeof reminders.$inferSelect;

export interface ReminderStoreDependencies {
  readonly db: Db;
  /** The instance's family, whose reminders these are. */
  readonly familyId: string;
  readonly clock: Clock;
}

/** The reminders table: writes in the caller's transaction, reads for the timer. */
export class ReminderStore {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: ReminderStoreDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  /** Deletes the scope's rows, then inserts its new ones, all in `tx`. */
  replace(tx: Db, replacement: ReminderReplacement): void {
    this.remove(tx, replacement);
    this.insert(tx, replacement.moduleKey, replacement.itemId, replacement.reminders);
  }

  insert(tx: Db, moduleKey: string, itemId: string, entries: readonly ReminderEntry[]): void {
    if (entries.length === 0) return;
    const createdAt = this.#clock.now();
    tx.insert(reminders)
      .values(
        entries.map((entry) => ({
          id: randomUUID(),
          familyId: this.#familyId,
          moduleKey,
          itemId,
          memberId: entry.memberId,
          type: entry.type,
          moment: entry.moment,
          params: entry.params === undefined ? null : JSON.stringify(entry.params),
          link: entry.link ?? null,
          createdAt,
        })),
      )
      .run();
  }

  remove(tx: Db, scope: ReminderScope): void {
    tx.delete(reminders).where(this.#inScope(scope)).run();
  }

  /** Whether the member has any reminder of the item left. */
  hasAny(tx: Db, moduleKey: string, itemId: string, memberId: string): boolean {
    const row = tx
      .select({ id: reminders.id })
      .from(reminders)
      .where(this.#inScope({ moduleKey, itemId, memberIds: [memberId] }))
      .limit(1)
      .get();
    return row !== undefined;
  }

  /** The moment of the earliest reminder, due or not; undefined when there is none. */
  earliestMoment(): Date | undefined {
    const [row] = this.#db
      .select({ earliest: min(reminders.moment) })
      .from(reminders)
      .where(eq(reminders.familyId, this.#familyId))
      .all();
    return row?.earliest ?? undefined;
  }

  /** Up to a batch of the reminders due at `now`, earliest first, but those of `skippedIds`. */
  due(now: Date, skippedIds: ReadonlySet<string> = new Set()): readonly StoredReminder[] {
    const conditions = [eq(reminders.familyId, this.#familyId), lte(reminders.moment, now)];
    if (skippedIds.size > 0) conditions.push(notInArray(reminders.id, [...skippedIds]));
    return this.#db
      .select()
      .from(reminders)
      .where(and(...conditions))
      .orderBy(asc(reminders.moment), asc(reminders.id))
      .limit(REMINDER_BATCH_SIZE)
      .all();
  }

  /** Deletes one reminder; false when it was gone already, such as replaced meanwhile. */
  deleteById(tx: Db, id: string): boolean {
    return (
      tx
        .delete(reminders)
        .where(and(eq(reminders.familyId, this.#familyId), eq(reminders.id, id)))
        .run().changes > 0
    );
  }

  /** Deletes every reminder of a removed member, in the removal's transaction. */
  deleteForMember(tx: Db, familyId: string, memberId: string): void {
    tx.delete(reminders)
      .where(and(eq(reminders.familyId, familyId), eq(reminders.memberId, memberId)))
      .run();
  }

  /** Deletes every reminder of a module whose data is deleted, in that transaction. */
  deleteForModule(tx: Db, familyId: string, moduleKey: string): void {
    tx.delete(reminders)
      .where(and(eq(reminders.familyId, familyId), eq(reminders.moduleKey, moduleKey)))
      .run();
  }

  #inScope(scope: ReminderScope): SQL {
    const conditions = [
      eq(reminders.familyId, this.#familyId),
      eq(reminders.moduleKey, scope.moduleKey),
      eq(reminders.itemId, scope.itemId),
    ];
    if (scope.memberIds !== undefined) {
      conditions.push(inArray(reminders.memberId, [...scope.memberIds]));
    }
    const condition = and(...conditions);
    if (condition === undefined) throw new Error("A reminder condition came out empty");
    return condition;
  }
}

/** What the port tells when it stores a reminder: the timer, to wake early for it. */
export interface ReminderWakeUp {
  nudge(moment: Date): void;
}

/** Builds the reminders port, which checks every entry before it writes. */
export function createModuleReminders(
  store: ReminderStore,
  types: NotificationTypeRegistry,
  timer: ReminderWakeUp,
): ModuleReminders {
  return {
    replaceForItem(tx, replacement) {
      const { moduleKey, itemId, memberIds } = replacement;
      for (const entry of replacement.reminders) {
        checkReminderEntry(types, moduleKey, entry);
        if (memberIds !== undefined && !memberIds.includes(entry.memberId)) {
          throw new ReminderRefusedError(
            `A reminder of ${itemId} is for member ${entry.memberId}, outside the members it replaces`,
          );
        }
      }
      store.replace(tx, replacement);
      const earliest = earliestOf(replacement.reminders);
      // Told before the commit: a rollback only wakes the timer for nothing, as it reads the
      // table when it wakes.
      if (earliest !== undefined) timer.nudge(earliest);
    },
    removeForItem(tx, scope) {
      store.remove(tx, scope);
    },
  };
}

/**
 * Throws unless the entry is one the module may store: a type it declares, for members, with a
 * valid moment and an app path for its link. Answers the registered type.
 */
export function checkReminderEntry(
  types: NotificationTypeRegistry,
  moduleKey: string,
  entry: ReminderEntry,
): RegisteredNotificationType {
  const registered = types.get(entry.type);
  if (registered === undefined) {
    throw new ReminderRefusedError(`No module declares the notification type ${entry.type}`);
  }
  if (registered.declaration.audience !== "members") {
    throw new ReminderRefusedError(`The notification type ${entry.type} is for admins`);
  }
  if (registered.moduleKey !== moduleKey) {
    throw new ReminderRefusedError(
      `Module ${moduleKey} may not store reminders of ${entry.type}, which isn't its own type`,
    );
  }
  if (Number.isNaN(entry.moment.getTime())) {
    throw new ReminderRefusedError(`A reminder of ${entry.type} has no valid moment`);
  }
  if (entry.link !== undefined && !isAppPath(entry.link)) {
    throw new ReminderRefusedError(
      `The reminder link ${JSON.stringify(entry.link)} is not an app path`,
    );
  }
  return registered;
}

function earliestOf(entries: readonly ReminderEntry[]): Date | undefined {
  let earliest: Date | undefined;
  for (const entry of entries) {
    if (earliest === undefined || entry.moment < earliest) earliest = entry.moment;
  }
  return earliest;
}

/** A stored row's params, as delivery takes them; only the port ever wrote them. */
export function paramsOf(reminder: StoredReminder): NotificationParams | undefined {
  if (reminder.params === null) return undefined;
  const parsed: unknown = JSON.parse(reminder.params);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`The params of reminder ${reminder.id} are not a JSON object`);
  }
  const params: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === "string" || typeof value === "number") params[key] = value;
  }
  return params;
}
