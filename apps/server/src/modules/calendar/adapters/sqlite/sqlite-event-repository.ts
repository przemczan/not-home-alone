import {
  and,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { ItemsMadeThrough } from "../../../../platform/modules/index.ts";
import {
  eventCategories,
  type CalendarEvent,
  type ChangedOccurrence,
  type EventCategory,
  type EventFields,
  type EventSeries,
} from "../../domain/event.ts";
import { storedRangeOf } from "../../domain/recurrence.ts";
import type { EventRepository, StoredRangeQuery } from "../../ports/event-repository.ts";
import { commentIdsOf } from "./sqlite-comment-repository.ts";
import {
  calendarEventComments,
  calendarEventExclusions,
  calendarEventMemberReminders,
  calendarEventParticipants,
  calendarEvents,
  calendarReminderSettings,
} from "./schema.ts";

type EventRow = typeof calendarEvents.$inferSelect;
type EventInsert = typeof calendarEvents.$inferInsert;

/** The latest moment a `Date` holds. */
const LATEST_MOMENT = new Date(8.64e15);

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteEventRepository implements EventRepository {
  readonly #db: Db;
  readonly #madeThrough: ItemsMadeThrough;

  constructor(db: Db, madeThrough: ItemsMadeThrough) {
    this.#db = db;
    this.#madeThrough = madeThrough;
  }

  find(familyId: string, eventId: string): EventSeries | undefined {
    const row = this.#db
      .select()
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.familyId, familyId),
          eq(calendarEvents.id, eventId),
          isNull(calendarEvents.seriesId),
        ),
      )
      .get();
    return row === undefined ? undefined : this.#withDetails(familyId, [row])[0];
  }

  inRange(familyId: string, viewerId: string | null, range: StoredRangeQuery): EventSeries[] {
    const seen = seenBy(viewerId);
    const rows = this.#db
      .select()
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.familyId, familyId),
          isNull(calendarEvents.seriesId),
          seen,
          lt(calendarEvents.startsAtUtc, range.to),
          or(
            and(isNull(calendarEvents.repeat), gte(calendarEvents.endsAtUtc, range.from)),
            and(
              isNotNull(calendarEvents.repeat),
              or(
                isNull(calendarEvents.repeatEndsAtUtc),
                gte(calendarEvents.repeatEndsAtUtc, range.from),
              ),
            ),
          ),
        ),
      )
      .all();
    // A changed occurrence moved into the range from before or after its series' own.
    const found = new Set(rows.map((row) => row.id));
    const movedIn = this.#db
      .selectDistinct({ seriesId: calendarEvents.seriesId })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.familyId, familyId),
          isNotNull(calendarEvents.seriesId),
          lt(calendarEvents.startsAtUtc, range.to),
          gte(calendarEvents.endsAtUtc, range.from),
        ),
      )
      .all()
      .flatMap((row) => (row.seriesId === null || found.has(row.seriesId) ? [] : [row.seriesId]));
    const more =
      movedIn.length === 0
        ? []
        : this.#db
            .select()
            .from(calendarEvents)
            .where(
              and(
                eq(calendarEvents.familyId, familyId),
                inArray(calendarEvents.id, movedIn),
                isNull(calendarEvents.seriesId),
                seen,
              ),
            )
            .all();
    return this.#withDetails(familyId, [...rows, ...more]);
  }

  save(series: EventSeries, splitOffId?: string): string[] {
    const { event } = series;
    this.#recordMadeThrough(event, splitOffId);
    const { id: _id, familyId: _familyId, createdAt: _createdAt, ...fields } = rowOf(event);
    this.#db
      .insert(calendarEvents)
      .values(rowOf(event))
      .onConflictDoUpdate({
        target: calendarEvents.id,
        set: fields,
        setWhere: eq(calendarEvents.familyId, event.familyId),
      })
      .run();
    const keptIds = series.changedOccurrences.map((changed) => changed.id);
    const droppedIds = this.#db
      .select({ id: calendarEvents.id })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.familyId, event.familyId),
          eq(calendarEvents.seriesId, event.id),
          notInArray(calendarEvents.id, keptIds),
        ),
      )
      .all()
      .map((row) => row.id);
    const droppedComments = deleteEvents(this.#db, event.familyId, droppedIds);
    for (const changed of series.changedOccurrences) {
      const row = changedRowOf(event, changed);
      const { id: _changedId, familyId: _changedFamily, createdAt: _made, ...changedFields } = row;
      this.#db
        .insert(calendarEvents)
        .values(row)
        .onConflictDoUpdate({
          target: calendarEvents.id,
          set: changedFields,
          setWhere: eq(calendarEvents.familyId, event.familyId),
        })
        .run();
    }
    this.#db
      .delete(calendarEventExclusions)
      .where(
        and(
          eq(calendarEventExclusions.familyId, event.familyId),
          eq(calendarEventExclusions.eventId, event.id),
        ),
      )
      .run();
    if (series.exclusions.length > 0) {
      this.#db
        .insert(calendarEventExclusions)
        .values(
          [...new Set(series.exclusions)].map((originalStart) => ({
            eventId: event.id,
            originalStart,
            familyId: event.familyId,
          })),
        )
        .run();
    }
    const holders: { readonly id: string; readonly participantIds: readonly string[] }[] = [
      event,
      ...series.changedOccurrences,
    ];
    this.#db
      .delete(calendarEventParticipants)
      .where(
        and(
          eq(calendarEventParticipants.familyId, event.familyId),
          inArray(
            calendarEventParticipants.eventId,
            holders.map((holder) => holder.id),
          ),
        ),
      )
      .run();
    const participants = holders.flatMap((holder) =>
      [...new Set(holder.participantIds)].map((memberId) => ({
        eventId: holder.id,
        memberId,
        familyId: event.familyId,
      })),
    );
    if (participants.length > 0) {
      this.#db.insert(calendarEventParticipants).values(participants).run();
    }
    return droppedComments;
  }

  delete(familyId: string, eventIds: readonly string[]): string[] {
    const commentIds = deleteEvents(this.#db, familyId, eventIds);
    this.#madeThrough.removed(eventIds);
    return commentIds;
  }

  // A range with no end, so a series whose changed occurrence was moved past its own end is kept.
  seenFrom(familyId: string, viewerId: string, from: Date): EventSeries[] {
    return this.inRange(familyId, viewerId, { from, to: LATEST_MOMENT });
  }

  visibleTo(eventId: string, memberId: string): boolean {
    const row = this.#db
      .select({ id: calendarEvents.id })
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.id, eventId),
          isNull(calendarEvents.seriesId),
          sql`${calendarEvents.familyId} = (SELECT family_id FROM members WHERE id = ${memberId})`,
          seenBy(memberId),
        ),
      )
      .get();
    return row !== undefined;
  }

  /** Asked before the event is written, as saving one made or changed is the same upsert. */
  #recordMadeThrough({ id, familyId }: CalendarEvent, splitOffId: string | undefined): void {
    const known = this.#db
      .select({ id: calendarEvents.id })
      .from(calendarEvents)
      .where(and(eq(calendarEvents.familyId, familyId), eq(calendarEvents.id, id)))
      .get();
    if (known === undefined && splitOffId === undefined) {
      this.#madeThrough.added(id);
      return;
    }
    if (known === undefined && splitOffId !== undefined) {
      this.#madeThrough.continued(id, splitOffId);
    }
    this.#madeThrough.changed(id);
  }

  /** The series rows as events, in the same order, each with its changed occurrences, exclusions and participants. */
  #withDetails(familyId: string, rows: readonly EventRow[]): EventSeries[] {
    if (rows.length === 0) return [];
    const seriesIds = rows.map((row) => row.id);
    const changedRows = this.#db
      .select()
      .from(calendarEvents)
      .where(
        and(eq(calendarEvents.familyId, familyId), inArray(calendarEvents.seriesId, seriesIds)),
      )
      .all();
    const exclusions = this.#db
      .select()
      .from(calendarEventExclusions)
      .where(
        and(
          eq(calendarEventExclusions.familyId, familyId),
          inArray(calendarEventExclusions.eventId, seriesIds),
        ),
      )
      .all();
    const participants = this.#db
      .select()
      .from(calendarEventParticipants)
      .where(
        and(
          eq(calendarEventParticipants.familyId, familyId),
          inArray(calendarEventParticipants.eventId, [
            ...seriesIds,
            ...changedRows.map((row) => row.id),
          ]),
        ),
      )
      .orderBy(calendarEventParticipants.memberId)
      .all();
    const participantsOf = Map.groupBy(participants, (participant) => participant.eventId);
    const idsOf = (rowId: string): string[] =>
      (participantsOf.get(rowId) ?? []).map((participant) => participant.memberId);
    const changedOf = Map.groupBy(changedRows, (row) => row.seriesId ?? "");
    const excludedOf = Map.groupBy(exclusions, (exclusion) => exclusion.eventId);
    return rows.map((row) => ({
      event: eventOf(row, idsOf(row.id)),
      changedOccurrences: (changedOf.get(row.id) ?? [])
        .map((changed) => changedOccurrenceOf(changed, idsOf(changed.id)))
        .toSorted((one, other) => (one.originalStart < other.originalStart ? -1 : 1)),
      exclusions: (excludedOf.get(row.id) ?? [])
        .map((exclusion) => exclusion.originalStart)
        .toSorted(),
    }));
  }
}

/** Shared, or the member's own private event; shared only for null, an integration session. */
function seenBy(memberId: string | null): SQL {
  if (memberId === null) return eq(calendarEvents.private, false);
  const seen = or(eq(calendarEvents.private, false), eq(calendarEvents.ownerId, memberId));
  if (seen === undefined) throw new Error("A visibility condition came out empty");
  return seen;
}

/**
 * Deletes the family's events, series or changed occurrences with these ids, through `db`, the
 * caller's transaction: their changed occurrences, the keys deleted alone, who takes part and
 * their comments go with them, by the foreign keys' cascade. Every path that deletes an event or a
 * changed occurrence, removing a member's private events included, goes through here, so what
 * comes to hang on an event later goes here too. Answers the ids of the comments that went, whose
 * notifications the caller withdraws once the transaction commits.
 */
export function deleteEvents(db: Db, familyId: string, eventIds: readonly string[]): string[] {
  if (eventIds.length === 0) return [];
  const commentIds = commentIdsOf(db, familyId, eventIds);
  db.delete(calendarEvents)
    .where(and(eq(calendarEvents.familyId, familyId), inArray(calendarEvents.id, [...eventIds])))
    .run();
  return commentIds;
}

/**
 * Deletes a removed member's private events through `db`, the removal's transaction. Their shared
 * events stay, still theirs, and so does their taking part in any event, shown as removed
 * (docs/modules/decisions/0012-removed-member-handler.md). Answers the ids of the events and of
 * the comments that went.
 */
export function deleteMemberPrivateEvents(
  db: Db,
  familyId: string,
  memberId: string,
): { readonly eventIds: string[]; readonly commentIds: string[] } {
  const eventIds = db
    .select({ id: calendarEvents.id })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.familyId, familyId),
        eq(calendarEvents.ownerId, memberId),
        eq(calendarEvents.private, true),
        isNull(calendarEvents.seriesId),
      ),
    )
    .all()
    .map((row) => row.id);
  return { eventIds, commentIds: deleteEvents(db, familyId, eventIds) };
}

/**
 * Deletes every event, changed occurrence, deleted key, participant, comment and reminder setting
 * of the family through `db`, the platform's open transaction; the rows pointing at an event first.
 * The platform deletes the module's notifications in the same transaction.
 */
export function deleteCalendarData(db: Db, familyId: string): void {
  db.delete(calendarEventComments).where(eq(calendarEventComments.familyId, familyId)).run();
  db.delete(calendarEventMemberReminders)
    .where(eq(calendarEventMemberReminders.familyId, familyId))
    .run();
  db.delete(calendarReminderSettings).where(eq(calendarReminderSettings.familyId, familyId)).run();
  db.delete(calendarEventParticipants)
    .where(eq(calendarEventParticipants.familyId, familyId))
    .run();
  db.delete(calendarEventExclusions).where(eq(calendarEventExclusions.familyId, familyId)).run();
  db.delete(calendarEvents)
    .where(and(eq(calendarEvents.familyId, familyId), isNotNull(calendarEvents.seriesId)))
    .run();
  db.delete(calendarEvents).where(eq(calendarEvents.familyId, familyId)).run();
}

function rowOf(event: CalendarEvent): EventInsert {
  const range = storedRangeOf(event);
  return {
    id: event.id,
    familyId: event.familyId,
    ownerId: event.ownerId,
    seriesId: null,
    originalStart: null,
    ...fieldColumnsOf(event),
    private: event.private,
    repeat: event.repeat,
    birthYear: event.birthYear,
    startsAtUtc: range.startsAt,
    endsAtUtc: range.endsAt,
    repeatEndsAtUtc: range.repeatEndsAt,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}

/**
 * A changed occurrence's row: its series' owner, private flag and year of birth, and a range of its
 * own.
 */
function changedRowOf(event: CalendarEvent, changed: ChangedOccurrence): EventInsert {
  const range = storedRangeOf(changed);
  return {
    id: changed.id,
    familyId: event.familyId,
    ownerId: event.ownerId,
    seriesId: event.id,
    originalStart: changed.originalStart,
    ...fieldColumnsOf(changed),
    private: event.private,
    repeat: null,
    birthYear: event.birthYear,
    startsAtUtc: range.startsAt,
    endsAtUtc: range.endsAt,
    repeatEndsAtUtc: null,
    createdAt: changed.createdAt,
    updatedAt: changed.updatedAt,
  };
}

function fieldColumnsOf(fields: EventFields) {
  return {
    title: fields.title,
    description: fields.description,
    place: fields.place,
    placeLinkModule: fields.placeLink?.module ?? null,
    placeLinkItemId: fields.placeLink?.itemId ?? null,
    category: fields.category,
    allDay: fields.allDay,
    startLocal: fields.startLocal,
    endLocal: fields.endLocal,
    timeZone: fields.allDay ? null : fields.timeZone,
  };
}

function eventOf(row: EventRow, participantIds: readonly string[]): CalendarEvent {
  return {
    id: row.id,
    familyId: row.familyId,
    ownerId: row.ownerId,
    private: row.private,
    repeat: row.repeat,
    birthYear: row.birthYear,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...fieldsOf(row, participantIds),
  };
}

function changedOccurrenceOf(row: EventRow, participantIds: readonly string[]): ChangedOccurrence {
  return {
    id: row.id,
    seriesId: row.seriesId ?? "",
    originalStart: row.originalStart ?? "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...fieldsOf(row, participantIds),
  };
}

function fieldsOf(row: EventRow, participantIds: readonly string[]): EventFields {
  return {
    title: row.title,
    description: row.description,
    place: row.place,
    placeLink:
      row.placeLinkModule === null || row.placeLinkItemId === null
        ? null
        : { module: row.placeLinkModule, itemId: row.placeLinkItemId },
    category: categoryOf(row.category),
    allDay: row.allDay,
    startLocal: row.startLocal,
    endLocal: row.endLocal,
    timeZone: row.timeZone,
    participantIds,
  };
}

/** A category the list no longer has reads as `other`. */
function categoryOf(text: string): EventCategory {
  return eventCategories.find((category) => category === text) ?? "other";
}
