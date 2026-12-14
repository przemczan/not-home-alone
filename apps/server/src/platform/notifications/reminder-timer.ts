import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { NotificationDelivery } from "./notification-delivery.ts";
import type { NotificationTypeRegistry, RegisteredNotificationType } from "./notification-types.ts";
import {
  checkReminderEntry,
  paramsOf,
  REMINDER_BATCH_SIZE,
  ReminderRefusedError,
  type ReminderStore,
  type ReminderWakeUp,
  type StoredReminder,
} from "./reminders.ts";

const MINUTE_MS = 60 * 1000;

/** The longest the timer sleeps, so it checks every minute whatever it was told. */
export const REMINDER_CHECK_INTERVAL_MS = MINUTE_MS;

/**
 * How late a reminder may still be sent (docs/notifications/decisions/0002-reminder-scheduling.md):
 * a later one is worse than none, so it is dropped, at any time and not only after a restart.
 */
export const REMINDER_LATENESS_LIMIT_MS = 15 * MINUTE_MS;

export interface ReminderTimerDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly store: ReminderStore;
  readonly types: NotificationTypeRegistry;
  readonly delivery: Pick<NotificationDelivery, "deliver">;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** What happened to one due reminder. */
type FiringOutcome = "sent" | "dropped" | "gone";

/**
 * The one reminder timer of the server process (docs/notifications/decisions/0006-reminders-as-built.md):
 * a single `setTimeout` set for the next due reminder, and never more than a minute away. Each due
 * reminder is deleted, with its item's next occurrence stored, before it is sent, so it is sent at
 * most once. The timer doesn't keep the process alive; {@link ReminderTimer.stop} clears it.
 */
export class ReminderTimer implements ReminderWakeUp {
  readonly #dependencies: ReminderTimerDependencies;
  #timer: NodeJS.Timeout | undefined;
  /** When the timer is set to wake, in the clock's milliseconds. */
  #wakeUpAt: number | undefined;
  #running: Promise<void> | undefined;
  #started = false;
  #stopped = false;

  constructor(dependencies: ReminderTimerDependencies) {
    this.#dependencies = dependencies;
  }

  /** Sends what is due now, which drops what a restart left too late, then sets the timer. */
  start(): Promise<void> {
    this.#started = true;
    return this.#wake();
  }

  /** Clears the timer and waits for the run in progress. */
  async stop(): Promise<void> {
    this.#stopped = true;
    this.#clear();
    await this.#running;
  }

  /** Wakes earlier for a reminder stored for `moment`; a later one waits for the wake-up set. */
  nudge(moment: Date): void {
    if (!this.#started || this.#stopped) return;
    const at = moment.getTime();
    if (this.#wakeUpAt === undefined || at < this.#wakeUpAt) this.#setWakeUp(at);
  }

  /** Fires every due reminder; never runs twice at once, a second call joins the first. */
  runDue(): Promise<void> {
    this.#running ??= this.#runAll().finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  /** Sets the timer for the earliest reminder, or a minute from now when that is later. */
  schedule(): void {
    if (this.#stopped) return;
    this.#setWakeUp(this.#dependencies.store.earliestMoment()?.getTime() ?? Infinity);
  }

  async #wake(): Promise<void> {
    this.#clear();
    try {
      await this.runDue();
    } finally {
      try {
        this.schedule();
      } catch (error) {
        // The table couldn't be read: try again in a minute rather than never.
        this.#dependencies.logger.error({ err: error }, "The reminder timer couldn't schedule");
        this.#setWakeUp(Infinity);
      }
    }
  }

  /**
   * Sets the timer for `at`, but never more than a minute away: a nudge during a run, when no
   * wake-up is set, may be for a reminder weeks ahead.
   */
  #setWakeUp(at: number): void {
    if (this.#stopped) return;
    this.#clear();
    const now = this.#dependencies.clock.now().getTime();
    const wakeUpAt = Math.min(at, now + REMINDER_CHECK_INTERVAL_MS);
    const delay = Math.max(0, wakeUpAt - now);
    this.#wakeUpAt = wakeUpAt;
    this.#timer = setTimeout(() => {
      void this.#wake();
    }, delay);
    this.#timer.unref();
  }

  #clear(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#wakeUpAt = undefined;
  }

  async #runAll(): Promise<void> {
    const { store, clock, logger } = this.#dependencies;
    // Rows whose firing failed before their delete committed: left for the next run, so one bad
    // row can't hold up the others.
    const failedIds = new Set<string>();
    let dropped = 0;
    for (;;) {
      let batch: readonly StoredReminder[];
      try {
        batch = store.due(clock.now(), failedIds);
      } catch (error) {
        logger.error({ err: error }, "The due reminders couldn't be read");
        break;
      }
      for (const reminder of batch) {
        if (this.#stopped) break;
        try {
          if ((await this.#fire(reminder)) === "dropped") dropped += 1;
        } catch (error) {
          failedIds.add(reminder.id);
          logger.error(
            { err: error, reminderId: reminder.id, type: reminder.type },
            "A reminder failed to fire",
          );
        }
      }
      if (this.#stopped || batch.length < REMINDER_BATCH_SIZE) break;
    }
    if (dropped > 0) {
      logger.warn({ dropped }, "Dropped reminders more than 15 minutes late");
    }
  }

  async #fire(reminder: StoredReminder): Promise<FiringOutcome> {
    const { db, types, clock, delivery, logger } = this.#dependencies;
    const now = clock.now();
    const registered = types.get(reminder.type);
    const deleted = db.transaction(
      (tx) => {
        if (!this.#dependencies.store.deleteById(tx, reminder.id)) return false;
        if (registered !== undefined) this.#storeNextOccurrence(tx, reminder, registered, now);
        return true;
      },
      { behavior: "immediate" },
    );
    if (!deleted) return "gone";
    if (registered === undefined) {
      logger.warn(
        { reminderId: reminder.id, type: reminder.type },
        "Dropped a reminder of a notification type no module declares",
      );
      return "gone";
    }
    if (now.getTime() - reminder.moment.getTime() > REMINDER_LATENESS_LIMIT_MS) return "dropped";
    // Delivery checks again that the member may see the module and the item now.
    const params = paramsOf(reminder);
    await delivery.deliver({
      type: reminder.type,
      recipients: { kind: "members", memberIds: [reminder.memberId] },
      itemId: reminder.itemId,
      ...(params === undefined ? {} : { params }),
      ...(reminder.link === null ? {} : { link: reminder.link }),
    });
    return "sent";
  }

  /**
   * Stores the item's next occurrence for the member once their last reminder of it is used up.
   * A hook that fails or answers what the module may not store is logged, and nothing is stored:
   * the used-up reminder still goes, so it can't fire again and again.
   */
  #storeNextOccurrence(
    tx: Db,
    reminder: StoredReminder,
    registered: RegisteredNotificationType,
    now: Date,
  ): void {
    const { store, familyId, types, logger } = this.#dependencies;
    const { declaration } = registered;
    const { moduleKey, itemId, memberId } = reminder;
    if (declaration.nextReminders === undefined || store.hasAny(tx, moduleKey, itemId, memberId)) {
      return;
    }
    const after = new Date(
      Math.max(reminder.moment.getTime(), now.getTime() - REMINDER_LATENESS_LIMIT_MS),
    );
    try {
      const next = declaration
        .nextReminders({ tx, familyId, itemId, memberId, after })
        .filter((entry) => entry.moment > after);
      for (const entry of next) {
        checkReminderEntry(types, moduleKey, entry);
        if (entry.memberId !== memberId) {
          throw new ReminderRefusedError(
            `The next reminders of ${itemId} for member ${memberId} include member ${entry.memberId}'s`,
          );
        }
      }
      store.insert(tx, moduleKey, itemId, next);
    } catch (error) {
      logger.error(
        { err: error, type: reminder.type, itemId },
        "The item's next reminders couldn't be stored",
      );
    }
  }
}
