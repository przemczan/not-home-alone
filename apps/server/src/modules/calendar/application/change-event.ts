import { randomUUID } from "node:crypto";
import { InvalidEvent, OccurrenceNotFound } from "../domain/errors.ts";
import {
  changesSchedule,
  fieldsOf,
  keptBirthYear,
  movedWith,
  splitSeries,
  validateEvent,
  type CalendarEvent,
  type ChangedOccurrence,
  type EventSeries,
  type EventTimes,
} from "../domain/event.ts";
import { mayEdit } from "../domain/event-permissions.ts";
import { addDuration, durationOf } from "../domain/event-time.ts";
import { isOnSchedule, occurrenceAt } from "../domain/recurrence.ts";
import type { Actor } from "./actor.ts";
import type { EventScope } from "./delete-event.ts";
import {
  seriesChangesOf,
  sharedChanges,
  validated,
  withChanges,
  type FieldChanges,
} from "./field-changes.ts";
import { checkParticipants } from "./participants.ts";
import { checkPlaceLink } from "./place-link.ts";
import { firstOccurrence, requiredOccurrence, shownAt, type ShownEvent } from "./shown-event.ts";
import { requireAllowed, visibleEvent } from "./visible-event.ts";
import type { CalendarWriting } from "./writing.ts";

/** A change to an event, one of its occurrences, or the ones from it on. */
export interface EventChangeRequest {
  /** `series` when left out; an event that doesn't repeat ignores it. */
  readonly scope?: EventScope | undefined;
  /** The occurrence changed, by its key; needed for `this` and `following`. */
  readonly occurrence?: string | undefined;
  readonly changes: FieldChanges;
}

/** What a change did, for the live events and the notifications once it commits, and the event to open. */
interface ChangeOutcome {
  readonly shown: ShownEvent;
  readonly changed: CalendarEvent;
  /** The new series a split made, from the occurrence on. */
  readonly created: CalendarEvent | null;
  /** The comments that went with the changed occurrences the change dropped. */
  readonly deletedCommentIds: readonly string[];
}

/**
 * Changes an event, one occurrence of a series (a changed occurrence keyed by its original start),
 * the ones from an occurrence on (a split into two series), or the whole series. Anyone who sees
 * the event may, with edit (docs/calendar/decisions/0006-edit-and-delete.md).
 */
export class ChangeEvent {
  readonly #writing: CalendarWriting;

  constructor(writing: CalendarWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `CalendarEventNotFound` for an event the actor doesn't see, `CalendarActionNotAllowed`
   * without edit, `OccurrenceNotFound` for a key that isn't one of the series', `InvalidEvent` for
   * `this` or `following` without an occurrence or a repeat for one occurrence,
   * `PlaceLinkNotAvailable` for a place link newly set that they may not open, and the domain's
   * errors for an event the rules refuse.
   */
  execute(actor: Actor, eventId: string, request: EventChangeRequest): ShownEvent {
    const { transactions, changes, reminders, commentNotifications } = this.#writing;
    const outcome = transactions.run((): ChangeOutcome => {
      const changed = this.#change(actor, eventId, request);
      if (changed.created === null) reminders.syncEvent(actor.familyId, changed.changed.id);
      else reminders.seriesSplit(actor.familyId, changed.changed.id, changed.created.id);
      return changed;
    });
    changes.eventChanged(outcome.changed);
    if (outcome.created !== null) changes.eventCreated(outcome.created);
    commentNotifications.commentsDeleted(outcome.deletedCommentIds);
    return outcome.shown;
  }

  #change(actor: Actor, eventId: string, request: EventChangeRequest): ChangeOutcome {
    const { events } = this.#writing;
    const series = visibleEvent(events, actor, eventId);
    requireAllowed(mayEdit(actor, series.event), "change");
    const { event } = series;
    const opened =
      request.occurrence === undefined ? undefined : occurrenceAt(series, request.occurrence);
    checkPlaceLink(
      this.#writing.placeLinks,
      actor,
      request.changes.placeLink,
      (opened ?? event).placeLink,
    );
    const scope = request.scope ?? "series";
    if (event.repeat === null || (scope === "series" && request.occurrence === undefined)) {
      return this.#changeSeries(series, request.changes);
    }
    const key = requiredOccurrence(series, request.occurrence);
    if (scope === "this") return this.#changeOccurrence(series, key, request.changes);
    if (scope === "series" || key === event.startLocal) {
      return this.#changeSeries(series, request.changes, key);
    }
    return this.#changeFollowing(series, key, request.changes);
  }

  /**
   * The whole event or series. Changed occurrences take the changes that aren't of the schedule;
   * when the schedule moves, those and the keys deleted alone that are off it now go, and the
   * changed occurrences left take the schedule's times again. Changed at one of its occurrences,
   * by `key`, the times are that occurrence's, and the series moves with it.
   */
  #changeSeries(series: EventSeries, request: FieldChanges, key?: string): ChangeOutcome {
    const { event } = series;
    const now = this.#writing.clock.now();
    const familyZone = this.#writing.timeZones.family();
    const moved = key === undefined ? undefined : movedOccurrence(series, key, request, familyZone);
    const seriesRequest =
      moved === undefined
        ? request
        : { ...request, ...movedWith(event.startLocal, moved.shownStart, moved.to) };
    const changes = seriesChangesOf(event, seriesRequest, familyZone);
    const fields = withChanges(event, changes);
    const changedEvent: CalendarEvent = {
      ...event,
      ...fields,
      repeat: changes.repeat === undefined ? event.repeat : changes.repeat,
      birthYear: keptBirthYear(event.birthYear, request.birthYear, fields.category),
      updatedAt: now,
    };
    const scheduleMoved = changesSchedule(event, changes);
    const shared = sharedChanges(changes);
    const kept = (occurrenceKey: string): boolean =>
      changedEvent.repeat !== null && (!scheduleMoved || isOnSchedule(changedEvent, occurrenceKey));
    const changedOccurrences = series.changedOccurrences
      .filter((changed) => kept(changed.originalStart))
      .map((changed): ChangedOccurrence => ({
        ...changed,
        ...shared,
        ...(scheduleMoved ? scheduleTimes(changedEvent, changed.originalStart) : {}),
        updatedAt: now,
      }));
    const exclusions = series.exclusions.filter(kept);
    validated(changedEvent, changedOccurrences);
    checkParticipants(this.#writing.members, changedEvent.participantIds, event.participantIds);
    const saved = { event: changedEvent, changedOccurrences, exclusions };
    const deletedCommentIds = this.#writing.events.save(saved);
    // The occurrence opened, where the change moved it.
    const shownKey =
      key === undefined || moved === undefined
        ? key
        : movedWith(key, moved.shownStart, moved.to).startLocal;
    const requested =
      shownKey === undefined || changedEvent.repeat === null
        ? undefined
        : occurrenceAt(saved, shownKey);
    return {
      shown: shownAt(this.#writing.members, saved, requested ?? firstOccurrence(saved)),
      changed: changedEvent,
      created: null,
      deletedCommentIds,
    };
  }

  /** One occurrence alone, as a changed occurrence keyed by its original start. */
  #changeOccurrence(series: EventSeries, key: string, request: FieldChanges): ChangeOutcome {
    if (request.repeat !== undefined) {
      throw new InvalidEvent("A repeat is changed for the series, not for one occurrence alone.");
    }
    const { event } = series;
    if (request.birthYear !== undefined && request.birthYear !== event.birthYear) {
      throw new InvalidEvent(
        "A year of birth is changed for the series, not for one occurrence alone.",
      );
    }
    const now = this.#writing.clock.now();
    const before = series.changedOccurrences.find((changed) => changed.originalStart === key);
    const current = occurrenceAt(series, key);
    if (current === undefined) throw new InvalidEvent("The occurrence isn't one of the series'.");
    const fields = withChanges(
      fieldsOf(current),
      seriesChangesOf(current, request, this.#writing.timeZones.family()),
    );
    const changed: ChangedOccurrence = {
      ...fields,
      id: before?.id ?? randomUUID(),
      seriesId: event.id,
      originalStart: key,
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    };
    validated(event, [changed]);
    checkParticipants(this.#writing.members, changed.participantIds, current.participantIds);
    const saved = {
      ...series,
      changedOccurrences: [
        ...series.changedOccurrences.filter((one) => one.originalStart !== key),
        changed,
      ],
    };
    const deletedCommentIds = this.#writing.events.save(saved);
    const shown = occurrenceAt(saved, key) ?? firstOccurrence(saved);
    return {
      shown: shownAt(this.#writing.members, saved, shown),
      changed: event,
      created: null,
      deletedCommentIds,
    };
  }

  /**
   * The occurrence and the ones after it: the series ends before it, and a new one, the same
   * owner's, starts there with the changes. Its changed occurrences and deleted keys from the
   * occurrence on move to the new series; when the schedule moves, the changed ones go, as Google
   * Calendar does, and the deleted keys off the new schedule.
   */
  #changeFollowing(series: EventSeries, key: string, request: FieldChanges): ChangeOutcome {
    const { event } = series;
    const now = this.#writing.clock.now();
    const kept = splitSeries(series, key, {}).following;
    const changes = seriesChangesOf(kept, request, this.#writing.timeZones.family());
    const split = splitSeries(series, key, changes);
    const ended: CalendarEvent = { ...event, repeat: split.ended, updatedAt: now };
    const following: CalendarEvent = {
      ...fieldsOf(split.following),
      repeat: split.following.repeat,
      id: randomUUID(),
      familyId: event.familyId,
      ownerId: event.ownerId,
      private: event.private,
      birthYear: keptBirthYear(event.birthYear, request.birthYear, split.following.category),
      createdAt: now,
      updatedAt: now,
    };
    const keptEvent: CalendarEvent = { ...event, ...fieldsOf(kept), repeat: kept.repeat };
    const scheduleMoved = changesSchedule(keptEvent, changes);
    const shared = sharedChanges(changes);
    const from = (occurrenceKey: string): boolean => occurrenceKey >= key;
    const movedChanges =
      following.repeat === null || scheduleMoved
        ? []
        : series.changedOccurrences
            .filter((changed) => from(changed.originalStart))
            .map((changed): ChangedOccurrence => ({
              ...changed,
              ...shared,
              seriesId: following.id,
              updatedAt: now,
            }));
    const movedExclusions = series.exclusions.filter(
      (excluded) => from(excluded) && isOnSchedule(following, excluded),
    );
    validated(ended);
    validated(following, movedChanges);
    checkParticipants(this.#writing.members, following.participantIds, kept.participantIds);
    const newSeries = {
      event: following,
      changedOccurrences: movedChanges,
      exclusions: movedExclusions,
    };
    // The new series first, so the changed occurrences it takes over are its own before the old
    // series lets go of the rest, the changed occurrences the move drops with their comments.
    this.#writing.events.save(newSeries, event.id);
    const deletedCommentIds = this.#writing.events.save({
      event: ended,
      changedOccurrences: series.changedOccurrences.filter(
        (changed) => !from(changed.originalStart),
      ),
      exclusions: series.exclusions.filter((excluded) => !from(excluded)),
    });
    return {
      shown: shownAt(this.#writing.members, newSeries, firstOccurrence(newSeries)),
      changed: ended,
      created: following,
      deletedCommentIds,
    };
  }
}

/** An occurrence's times before a change for its whole series, and after it. */
interface MovedOccurrence {
  readonly shownStart: string;
  readonly to: EventTimes;
}

/**
 * Where a change for the whole series, made at the occurrence with the key, moves that occurrence;
 * undefined when it leaves its times as they are. Throws for times the rules refuse.
 */
function movedOccurrence(
  series: EventSeries,
  key: string,
  request: FieldChanges,
  familyZone: string,
): MovedOccurrence | undefined {
  if (
    request.allDay === undefined &&
    request.startLocal === undefined &&
    request.endLocal === undefined
  ) {
    return undefined;
  }
  const shown = occurrenceAt(series, key);
  if (shown === undefined) throw new OccurrenceNotFound();
  const to = withChanges(fieldsOf(shown), seriesChangesOf(shown, request, familyZone));
  validateEvent({
    ...to,
    ownerId: series.event.ownerId,
    private: series.event.private,
    repeat: null,
  });
  return { shownStart: shown.startLocal, to };
}

/** The times the schedule gives the occurrence with the key, as a changed one takes them again. */
function scheduleTimes(
  event: CalendarEvent,
  key: string,
): Pick<ChangedOccurrence, "allDay" | "startLocal" | "endLocal" | "timeZone"> {
  return {
    allDay: event.allDay,
    startLocal: key,
    endLocal: addDuration(key, durationOf(event)),
    timeZone: event.timeZone,
  };
}
