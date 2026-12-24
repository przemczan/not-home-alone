import type { Clock } from "../clock.ts";
import type { Logger } from "../logger.ts";
import type { BackupService } from "./backup-service.ts";
import { BackupBusyError } from "./backup-types.ts";
import { addDays, localDay, zonedTime } from "../zoned-time.ts";

/** The daily backup runs at 03:00 in the family's time zone, when the family is least likely to be using the app. */
export const DAILY_BACKUP_HOUR = 3;

const MINUTE_MS = 60 * 1000;
const DEFAULT_CATCH_UP_DELAY_MS = 5 * MINUTE_MS;
const DEFAULT_MAX_SLEEP_MS = 60 * MINUTE_MS;
const DEFAULT_BUSY_RETRY_MS = 5 * MINUTE_MS;

export interface DailyBackupTimerTiming {
  /** How long after start a missed day's backup runs, so it doesn't slow the start; 5 minutes. */
  readonly catchUpDelayMs?: number;
  /** The longest the timer sleeps before working the next run out again; 1 hour. */
  readonly maxSleepMs?: number;
  /** How soon a run another backup held off is tried again; 5 minutes. */
  readonly busyRetryMs?: number;
}

export interface DailyBackupTimerDependencies {
  readonly backups: Pick<BackupService, "runDaily" | "status">;
  /** The family's time zone, read on every wake, so a change moves the next run. */
  readonly timeZone: () => string;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly timing?: DailyBackupTimerTiming;
}

/**
 * Runs the daily backup in the app process (docs/installation/updates-and-backups.md#backups,
 * there is no systemd timer): once a local day, at {@link DAILY_BACKUP_HOUR}:00 in the family's
 * time zone. A single `setTimeout`, never more than `maxSleepMs` away, so a DST change, a new time
 * zone or a jump of the system clock is caught at the next wake. A day missed while the server was
 * down runs `catchUpDelayMs` after start. The day's run is kept in `backup_status`, so a restart
 * never runs a day twice. The timer doesn't keep the process alive; {@link stop} clears it.
 */
export class DailyBackupTimer {
  readonly #dependencies: DailyBackupTimerDependencies;
  readonly #catchUpDelayMs: number;
  readonly #maxSleepMs: number;
  readonly #busyRetryMs: number;
  #timer: NodeJS.Timeout | undefined;
  #running: Promise<void> | undefined;
  /** A catch-up or a retry: the timer runs then rather than at the next 03:00. */
  #pendingAt: Date | undefined;
  /** The last day this process ran, in case `backup_status` couldn't keep it. */
  #lastRunDay: string | undefined;
  /** The day being run now, which counts as done while it runs. */
  #runningDay: string | undefined;
  #stopped = false;

  constructor(dependencies: DailyBackupTimerDependencies) {
    this.#dependencies = dependencies;
    this.#catchUpDelayMs = dependencies.timing?.catchUpDelayMs ?? DEFAULT_CATCH_UP_DELAY_MS;
    this.#maxSleepMs = dependencies.timing?.maxSleepMs ?? DEFAULT_MAX_SLEEP_MS;
    this.#busyRetryMs = dependencies.timing?.busyRetryMs ?? DEFAULT_BUSY_RETRY_MS;
  }

  /** Sets the timer, with a catch-up when today's run is past and not done. */
  start(): void {
    this.#stopped = false;
    try {
      const now = this.#dependencies.clock.now();
      if (this.#dueDay(now) !== undefined) {
        this.#pendingAt = new Date(now.getTime() + this.#catchUpDelayMs);
      }
    } catch (error) {
      this.#dependencies.logger.error(
        { err: error },
        "The daily backup couldn't check for a missed day",
      );
    }
    this.#schedule();
  }

  /** Clears the timer and waits for a running backup. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    await this.#running;
  }

  /**
   * When the next run is due: the catch-up or retry when one is pending, else the next
   * {@link DAILY_BACKUP_HOUR}:00 local whose day isn't done; now when that is past.
   */
  nextRunAt(): Date {
    if (this.#pendingAt !== undefined) return this.#pendingAt;
    const now = this.#dependencies.clock.now();
    const timeZone = this.#dependencies.timeZone();
    const today = localDay(now, timeZone);
    const done = this.#doneDay();
    const day = done !== undefined && done >= today ? addDays(done, 1) : today;
    const at = zonedTime(day, DAILY_BACKUP_HOUR, timeZone);
    return at < now ? now : at;
  }

  /** Today's local day when its run is past its time and not done; undefined otherwise. */
  #dueDay(now: Date): string | undefined {
    const timeZone = this.#dependencies.timeZone();
    const today = localDay(now, timeZone);
    const done = this.#doneDay();
    if (done !== undefined && done >= today) return undefined;
    return now >= zonedTime(today, DAILY_BACKUP_HOUR, timeZone) ? today : undefined;
  }

  /** The latest day run or running, as `backup_status` or this process knows it. */
  #doneDay(): string | undefined {
    const days = [
      this.#dependencies.backups.status().lastDailyDay,
      this.#lastRunDay,
      this.#runningDay,
    ];
    return days.reduce<string | undefined>(
      (latest, day) => (day !== undefined && (latest === undefined || day > latest) ? day : latest),
      undefined,
    );
  }

  #schedule(): void {
    if (this.#stopped) return;
    clearTimeout(this.#timer);
    const now = this.#dependencies.clock.now().getTime();
    let delay = this.#maxSleepMs;
    try {
      delay = Math.min(Math.max(0, this.nextRunAt().getTime() - now), this.#maxSleepMs);
    } catch (error) {
      // The status or the time zone couldn't be read: work it out again at the next wake.
      this.#dependencies.logger.error({ err: error }, "The daily backup couldn't be scheduled");
    }
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#running = this.#wake().finally(() => {
        this.#running = undefined;
        this.#schedule();
      });
    }, delay);
    this.#timer.unref();
  }

  async #wake(): Promise<void> {
    const { clock, logger } = this.#dependencies;
    const now = clock.now();
    if (this.#pendingAt !== undefined && now < this.#pendingAt) return;
    this.#pendingAt = undefined;
    let day: string | undefined;
    try {
      day = this.#dueDay(now);
    } catch (error) {
      logger.error({ err: error }, "The daily backup couldn't check whether it is due");
      return;
    }
    if (day !== undefined && !this.#stopped) await this.#run(day);
  }

  async #run(day: string): Promise<void> {
    const { backups, clock, logger } = this.#dependencies;
    this.#runningDay = day;
    try {
      const result = await backups.runDaily(day);
      this.#lastRunDay = day;
      if (result.failure === undefined) logger.info({ day }, "The daily backup ran");
      else logger.warn({ day, failure: result.failure }, "The daily backup failed");
    } catch (error) {
      if (error instanceof BackupBusyError) {
        // A backup by hand or a pre-update one: today's waits for it rather than being lost.
        logger.info({ day }, "The daily backup waits for another backup");
        this.#pendingAt = new Date(clock.now().getTime() + this.#busyRetryMs);
        return;
      }
      // Nothing was recorded for the day: tried again at the next wake, not straight away.
      logger.error({ err: error, day }, "The daily backup couldn't run");
      this.#pendingAt = new Date(clock.now().getTime() + this.#maxSleepMs);
    } finally {
      this.#runningDay = undefined;
    }
  }
}
