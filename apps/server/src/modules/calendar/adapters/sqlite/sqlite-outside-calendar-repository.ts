import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { addDays, instantOf } from "../../domain/event-time.ts";
import type { OutsideCalendar } from "../../domain/outside-calendar.ts";
import type {
  OutsideCalendarChanges,
  OutsideCalendarRepository,
  StoredOutsideOccurrence,
} from "../../ports/outside-calendar-repository.ts";
import type { OutsideOccurrence, OutsideTimes } from "../../ports/outside-file-reader.ts";
import {
  calendarOutsideCalendars,
  calendarOutsideHidden,
  calendarOutsideOccurrences,
} from "./schema.ts";

type OccurrenceRow = typeof calendarOutsideOccurrences.$inferSelect;

/** The furthest a zone's day starts before, or ends after, the same day in UTC. */
const WIDEST_ZONE_OFFSET_MS = 14 * 60 * 60 * 1000;

/** The outside calendars, and their occurrences apart from the family's own events. */
export class SqliteOutsideCalendarRepository implements OutsideCalendarRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): readonly OutsideCalendar[] {
    return this.#db
      .select()
      .from(calendarOutsideCalendars)
      .where(eq(calendarOutsideCalendars.familyId, familyId))
      .all();
  }

  listAll(): readonly OutsideCalendar[] {
    // SQLite sorts null, never tried, first.
    return this.#db
      .select()
      .from(calendarOutsideCalendars)
      .orderBy(asc(calendarOutsideCalendars.lastAttemptAt))
      .all();
  }

  find(familyId: string, id: string): OutsideCalendar | undefined {
    return this.#db.select().from(calendarOutsideCalendars).where(calendarIs(familyId, id)).get();
  }

  add(calendar: OutsideCalendar): void {
    this.#db.insert(calendarOutsideCalendars).values(calendar).run();
  }

  update(familyId: string, id: string, changes: OutsideCalendarChanges): void {
    this.#db.update(calendarOutsideCalendars).set(changes).where(calendarIs(familyId, id)).run();
  }

  delete(familyId: string, id: string): void {
    deleteCalendars(this.#db, familyId, [id]);
  }

  replaceOccurrences(
    familyId: string,
    calendarId: string,
    occurrences: readonly OutsideOccurrence[],
  ): void {
    this.#db
      .delete(calendarOutsideOccurrences)
      .where(occurrencesOf(familyId, [calendarId]))
      .run();
    // Prepared once, as a calendar has up to 20,000.
    const insert = this.#db
      .insert(calendarOutsideOccurrences)
      .values({
        familyId,
        calendarId,
        title: sql.placeholder("title"),
        place: sql.placeholder("place"),
        description: sql.placeholder("description"),
        allDay: sql.placeholder("allDay"),
        startDate: sql.placeholder("startDate"),
        endDate: sql.placeholder("endDate"),
        startsAt: sql.placeholder("startsAt"),
        endsAt: sql.placeholder("endsAt"),
      })
      .prepare();
    for (const occurrence of occurrences) {
      insert.run({ ...occurrence.texts, ...timeColumnsOf(occurrence) });
    }
  }

  occurrencesNear(
    familyId: string,
    calendarIds: readonly string[],
    range: { readonly from: Date; readonly to: Date },
  ): readonly StoredOutsideOccurrence[] {
    if (calendarIds.length === 0) return [];
    return this.#db
      .select()
      .from(calendarOutsideOccurrences)
      .where(occurrencesIn(familyId, calendarIds, range))
      .all()
      .map(occurrenceOf);
  }

  findOccurrence(
    familyId: string,
    calendarIds: readonly string[],
    id: string,
  ): StoredOutsideOccurrence | undefined {
    if (calendarIds.length === 0) return undefined;
    const row = this.#db
      .select()
      .from(calendarOutsideOccurrences)
      .where(
        and(occurrencesOf(familyId, calendarIds), eq(calendarOutsideOccurrences.id, Number(id))),
      )
      .get();
    return row === undefined ? undefined : occurrenceOf(row);
  }

  // One calendar at a time, so the index gives them by start and the limit ends the reading.
  nextOccurrences(
    familyId: string,
    calendarId: string,
    range: { readonly from: Date; readonly to: Date },
    limit: number,
  ): readonly StoredOutsideOccurrence[] {
    return this.#db
      .select()
      .from(calendarOutsideOccurrences)
      .where(occurrencesIn(familyId, [calendarId], range))
      .orderBy(asc(calendarOutsideOccurrences.startsAt))
      .limit(limit)
      .all()
      .map(occurrenceOf);
  }

  hiddenBy(familyId: string, memberId: string): ReadonlySet<string> {
    const rows = this.#db
      .select({ calendarId: calendarOutsideHidden.calendarId })
      .from(calendarOutsideHidden)
      .where(hiddenByMember(familyId, memberId))
      .all();
    return new Set(rows.map((row) => row.calendarId));
  }

  setHidden(familyId: string, memberId: string, calendarId: string, hidden: boolean): void {
    if (hidden) {
      this.#db
        .insert(calendarOutsideHidden)
        .values({ familyId, memberId, calendarId })
        .onConflictDoNothing()
        .run();
      return;
    }
    this.#db
      .delete(calendarOutsideHidden)
      .where(
        and(hiddenByMember(familyId, memberId), eq(calendarOutsideHidden.calendarId, calendarId)),
      )
      .run();
  }
}

/**
 * Deletes a removed member's private outside calendars and what they hid, through `db`, the
 * transaction of the removal; their shared ones stay, as their shared events do.
 */
export function deleteMemberOutsideCalendars(db: Db, familyId: string, memberId: string): void {
  db.delete(calendarOutsideHidden).where(hiddenByMember(familyId, memberId)).run();
  const theirPrivate = db
    .select({ id: calendarOutsideCalendars.id })
    .from(calendarOutsideCalendars)
    .where(
      and(
        eq(calendarOutsideCalendars.familyId, familyId),
        eq(calendarOutsideCalendars.ownerId, memberId),
        eq(calendarOutsideCalendars.private, true),
      ),
    )
    .all();
  deleteCalendars(
    db,
    familyId,
    theirPrivate.map((row) => row.id),
  );
}

/** Deletes the family's outside calendars and all that is kept of them, through `db`. */
export function deleteOutsideCalendars(db: Db, familyId: string): void {
  db.delete(calendarOutsideHidden).where(eq(calendarOutsideHidden.familyId, familyId)).run();
  db.delete(calendarOutsideOccurrences)
    .where(eq(calendarOutsideOccurrences.familyId, familyId))
    .run();
  db.delete(calendarOutsideCalendars).where(eq(calendarOutsideCalendars.familyId, familyId)).run();
}

/** Its hiding and occurrences go first, by the indexes that start with the family. */
function deleteCalendars(db: Db, familyId: string, ids: readonly string[]): void {
  if (ids.length === 0) return;
  db.delete(calendarOutsideHidden)
    .where(
      and(
        eq(calendarOutsideHidden.familyId, familyId),
        inArray(calendarOutsideHidden.calendarId, [...ids]),
      ),
    )
    .run();
  db.delete(calendarOutsideOccurrences).where(occurrencesOf(familyId, ids)).run();
  db.delete(calendarOutsideCalendars)
    .where(
      and(
        eq(calendarOutsideCalendars.familyId, familyId),
        inArray(calendarOutsideCalendars.id, [...ids]),
      ),
    )
    .run();
}

function calendarIs(familyId: string, id: string) {
  return and(eq(calendarOutsideCalendars.familyId, familyId), eq(calendarOutsideCalendars.id, id));
}

function occurrencesOf(familyId: string, calendarIds: readonly string[]) {
  return and(
    eq(calendarOutsideOccurrences.familyId, familyId),
    inArray(calendarOutsideOccurrences.calendarId, [...calendarIds]),
  );
}

function occurrencesIn(
  familyId: string,
  calendarIds: readonly string[],
  range: { readonly from: Date; readonly to: Date },
) {
  return and(
    occurrencesOf(familyId, calendarIds),
    lt(calendarOutsideOccurrences.startsAt, range.to),
    gte(calendarOutsideOccurrences.endsAt, range.from),
  );
}

function hiddenByMember(familyId: string, memberId: string) {
  return and(
    eq(calendarOutsideHidden.familyId, familyId),
    eq(calendarOutsideHidden.memberId, memberId),
  );
}

function timeColumnsOf(times: OutsideTimes) {
  if (!times.allDay) {
    const { startsAt, endsAt } = times;
    return { allDay: false, startDate: null, endDate: null, startsAt, endsAt };
  }
  const { startDate, endDate } = times;
  const lastDayEnds = instantOf(addDays(endDate, 1), "UTC");
  return {
    allDay: true,
    startDate,
    endDate,
    startsAt: new Date(instantOf(startDate, "UTC").getTime() - WIDEST_ZONE_OFFSET_MS),
    endsAt: new Date(lastDayEnds.getTime() + WIDEST_ZONE_OFFSET_MS),
  };
}

function occurrenceOf(row: OccurrenceRow): StoredOutsideOccurrence {
  const { title, place, description, startDate, endDate } = row;
  const shared = {
    id: String(row.id),
    calendarId: row.calendarId,
    texts: { title, place, description },
  };
  // The table's own check: the dates are there exactly when it is all-day.
  return startDate !== null && endDate !== null
    ? { ...shared, allDay: true, startDate, endDate }
    : { ...shared, allDay: false, startsAt: row.startsAt, endsAt: row.endsAt };
}
