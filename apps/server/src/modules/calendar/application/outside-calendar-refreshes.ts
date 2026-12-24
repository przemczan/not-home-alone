import type { Logger } from "../../../platform/logger.ts";
import type {
  FetchValidators,
  OutgoingFetch,
  OutgoingFetchFailure,
} from "../../../platform/outgoing-requests/outgoing-fetch.ts";
import type { OutsideCalendar, OutsideCalendarError } from "../domain/outside-calendar.ts";
import { expansionIsOld, outsideRangeToExpand } from "../domain/outside-range.ts";
import type { Clock } from "../ports/clock.ts";
import type { LinkSeal } from "../ports/link-seal.ts";
import type { Members } from "../ports/members.ts";
import type { OutsideCalendarChanges as ChangeAnnouncements } from "../ports/outside-calendar-changes.ts";
import type {
  OutsideCalendarChanges,
  OutsideCalendarRepository,
} from "../ports/outside-calendar-repository.ts";
import type { OutsideFileReader, OutsideOccurrence } from "../ports/outside-file-reader.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

/** A little under the hour the chore runs at, so a calendar isn't left for the round after. */
const REFRESH_EVERY_MS = 55 * 60 * 1000;
const FILE_MAX_BYTES = 5 * 1024 * 1024;
/** For the whole fetch, redirects included. */
const FETCH_TIMEOUT_MS = 30 * 1000;
const ICAL_FILE = "text/calendar, text/plain;q=0.5, */*;q=0.1";
const NO_VALIDATORS: FetchValidators = { etag: null, lastModified: null };

export interface OutsideCalendarRefreshesDependencies {
  readonly calendars: OutsideCalendarRepository;
  readonly transactions: TransactionRunner;
  readonly links: LinkSeal;
  readonly outgoingFetch: OutgoingFetch;
  readonly reader: OutsideFileReader;
  readonly members: Pick<Members, "find" | "permissionOf">;
  readonly timeZones: Pick<TimeZones, "family">;
  readonly changes: ChangeAnnouncements;
  /** Whether the calendar module is on, asked before each fetch. */
  readonly calendarIsOn: () => boolean;
  readonly clock: Clock;
  readonly logger: Pick<Logger, "warn">;
}

/** Which calendar to refresh. */
type CalendarKey = Pick<OutsideCalendar, "familyId" | "id">;

/** What a refresh came to: the file didn't change, its new occurrences, or why it failed. */
type Outcome =
  | { readonly kind: "not-modified" }
  | {
      readonly kind: "read";
      readonly occurrences: readonly OutsideOccurrence[];
      readonly skipped: number;
      readonly validators: FetchValidators;
      readonly timeZone: string;
    }
  | { readonly kind: "failed"; readonly error: OutsideCalendarError };

/**
 * Keeps outside calendars up to date, one at a time over the whole server
 * (docs/calendar/decisions/0014-outside-calendars.md): every refresh waits its turn here, the
 * hourly ones and those a member asks for alike. A failed one leaves the last good copy.
 */
export class OutsideCalendarRefreshes {
  readonly #dependencies: OutsideCalendarRefreshesDependencies;
  /** By calendar id, in the order they were asked for. */
  readonly #waiting = new Map<string, CalendarKey>();
  #refreshingId: string | undefined;
  #round: Promise<void> | undefined;

  constructor(dependencies: OutsideCalendarRefreshesDependencies) {
    this.#dependencies = dependencies;
  }

  /** Whether the calendar's refresh is running or waiting for its turn. */
  isRefreshing(calendarId: string): boolean {
    return this.#refreshingId === calendarId || this.#waiting.has(calendarId);
  }

  /**
   * Refreshes the calendar in its turn. One already running doesn't count, as it may have started
   * with the link just replaced.
   */
  request({ familyId, id }: CalendarKey): void {
    this.#waiting.set(id, { familyId, id });
    void this.#refreshWaiting();
  }

  /**
   * Refreshes every calendar last tried about an hour ago or more, the longest ago first; resolves
   * once nothing waits any more. By last attempt, so a restart doesn't fetch everything again.
   */
  async refreshDue(): Promise<void> {
    const { calendars, calendarIsOn, clock } = this.#dependencies;
    if (!calendarIsOn()) return;
    const dueBefore = clock.now().getTime() - REFRESH_EVERY_MS;
    for (const { familyId, id, lastAttemptAt } of calendars.listAll()) {
      const due = lastAttemptAt === null || lastAttemptAt.getTime() <= dueBefore;
      if (due && !this.isRefreshing(id)) this.#waiting.set(id, { familyId, id });
    }
    await this.#refreshWaiting();
  }

  #refreshWaiting(): Promise<void> {
    this.#round ??= this.#refreshInTurn().then(() => {
      this.#round = undefined;
      // One asked for since the last look at the queue would wait for the next hour otherwise.
      return this.#waiting.size > 0 ? this.#refreshWaiting() : undefined;
    });
    return this.#round;
  }

  /** Never rejects, as nobody may be waiting for it. */
  async #refreshInTurn(): Promise<void> {
    for (;;) {
      const [next] = this.#waiting.values();
      if (next === undefined) return;
      this.#waiting.delete(next.id);
      this.#refreshingId = next.id;
      let refreshed: OutsideCalendar | undefined;
      try {
        refreshed = await this.#refresh(next);
      } catch {
        // Such as the database closed as the server stops. The error itself isn't logged, as it
        // may hold the link.
        this.#logFailure(next.id, "unexpected");
      } finally {
        this.#refreshingId = undefined;
      }
      // Only now, so a screen that asks again sees the refresh ended.
      if (refreshed !== undefined) this.#dependencies.changes.changed(refreshed);
    }
  }

  /** The calendar as its refresh found it, or undefined when it wasn't to be refreshed. */
  async #refresh({ familyId, id }: CalendarKey): Promise<OutsideCalendar | undefined> {
    const { calendars, clock, calendarIsOn } = this.#dependencies;
    if (!calendarIsOn()) return undefined;
    const calendar = calendars.find(familyId, id);
    if (calendar === undefined || !this.#isSeen(calendar)) return undefined;
    const startedAt = clock.now();
    calendars.update(familyId, id, { lastAttemptAt: startedAt });
    const outcome = await this.#fetchAndRead(calendar, startedAt);
    if (outcome.kind === "failed") this.#logFailure(id, outcome.error);
    return this.#keep(calendar, outcome, startedAt);
  }

  /** A private calendar isn't fetched while its owner can't see it; nobody else does. */
  #isSeen(calendar: OutsideCalendar): boolean {
    if (!calendar.private) return true;
    const { members } = this.#dependencies;
    const owner = members.find(calendar.ownerId);
    if (owner === undefined || owner.disabled) return false;
    const { memberId, role } = owner;
    return members.permissionOf({ memberId, role, isAdmin: false }) !== "none";
  }

  async #fetchAndRead(calendar: OutsideCalendar, now: Date): Promise<Outcome> {
    const { links, outgoingFetch, reader, timeZones } = this.#dependencies;
    const link = links.open(calendar.sealedLink, calendar.id);
    if (link === undefined) return failed("link-unreadable");
    // Checked again, as an admin may have taken its host off the list since.
    const url = outgoingFetch.fetchableUrl(link);
    if (url === undefined) return failed("address-not-allowed");

    const timeZone = timeZones.family();
    const fetched = await outgoingFetch.fetch({
      url,
      accept: ICAL_FILE,
      validators: validatorsToSend(calendar, timeZone, now),
      maxBytes: FILE_MAX_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
    });
    if (fetched.kind === "failed") return failed(errorOfFetch(fetched.reason));
    if (fetched.kind === "not-modified") return fetched;

    const file = await reader.read(fetched.body, {
      familyTimeZone: timeZone,
      ...outsideRangeToExpand(now),
    });
    if (file.kind === "failed") return failed(file.reason);
    const { occurrences, skipped } = file;
    return { kind: "read", occurrences, skipped, validators: fetched.validators, timeZone };
  }

  /**
   * Keeps the outcome and answers the calendar as it is now; nothing when it was removed or given
   * another link meanwhile, whose own refresh follows.
   */
  #keep(before: OutsideCalendar, outcome: Outcome, startedAt: Date): OutsideCalendar | undefined {
    const { calendars, transactions } = this.#dependencies;
    const { familyId, id } = before;
    return transactions.run(() => {
      const calendar = calendars.find(familyId, id);
      if (calendar === undefined || !calendar.sealedLink.equals(before.sealedLink)) {
        return undefined;
      }
      if (outcome.kind === "read") {
        calendars.replaceOccurrences(familyId, id, outcome.occurrences);
      }
      calendars.update(familyId, id, this.#changesOf(outcome, startedAt));
      return calendar;
    });
  }

  #changesOf(outcome: Outcome, startedAt: Date): OutsideCalendarChanges {
    if (outcome.kind === "failed") return { lastError: outcome.error };
    const succeeded = { lastError: null, lastUpdatedAt: this.#dependencies.clock.now() };
    if (outcome.kind === "not-modified") return succeeded;
    return {
      ...succeeded,
      ...outcome.validators,
      lastExpandedAt: startedAt,
      expandedTimeZone: outcome.timeZone,
      skippedEvents: outcome.skipped,
    };
  }

  #logFailure(outsideCalendarId: string, error: OutsideCalendarError | "unexpected"): void {
    this.#dependencies.logger.warn(
      { outsideCalendarId, error },
      "An outside calendar wasn't refreshed",
    );
  }
}

/**
 * None when the file is needed even if it didn't change: to move the range on, or to place events
 * without a zone in the family's new one.
 */
function validatorsToSend(
  { etag, lastModified, lastExpandedAt, expandedTimeZone }: OutsideCalendar,
  timeZone: string,
  now: Date,
): FetchValidators {
  const mustRead =
    lastExpandedAt === null || expansionIsOld(lastExpandedAt, now) || expandedTimeZone !== timeZone;
  return mustRead ? NO_VALIDATORS : { etag, lastModified };
}

function errorOfFetch(reason: OutgoingFetchFailure): OutsideCalendarError {
  return reason === "too-large" ? "file-too-large" : reason;
}

function failed(error: OutsideCalendarError): Outcome {
  return { kind: "failed", error };
}
