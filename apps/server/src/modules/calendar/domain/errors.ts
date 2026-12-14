/** A calendar rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class CalendarError extends Error {}

/**
 * No event with the id that the caller may see. An event of another family, or another member's
 * private event, is not found either, so no answer tells which ids exist
 * (docs/calendar/decisions/0006-edit-and-delete.md).
 */
export class CalendarEventNotFound extends CalendarError {
  override readonly name = "CalendarEventNotFound";
  constructor() {
    super("There is no such event.");
  }
}

/** The event has no occurrence with the key: it isn't on its schedule, or it was deleted. */
export class OccurrenceNotFound extends CalendarError {
  override readonly name = "OccurrenceNotFound";
  constructor() {
    super("The event has no such occurrence.");
  }
}

/** The caller sees the event but may not do this to it (docs/calendar/spec.md, Who may do what). */
export class CalendarActionNotAllowed extends CalendarError {
  override readonly name = "CalendarActionNotAllowed";
  constructor(action: string) {
    super(`You may not ${action} this event.`);
  }
}

/** The event's end is before its start. */
export class EventEndsBeforeStart extends CalendarError {
  override readonly name = "EventEndsBeforeStart";
  constructor() {
    super("The event ends before it starts.");
  }
}

/**
 * A repeat that doesn't fall on the start: a weekly rule without the start's weekday, or a
 * monthly rule on another day than the start's, which an RFC 5545 feed can't say
 * (docs/calendar/decisions/0008-events-core-as-built.md).
 */
export class RepeatNotOnStart extends CalendarError {
  override readonly name = "RepeatNotOnStart";
}

/**
 * A year of birth the event can't have: it isn't a birthday, or the year is before 1900 or after
 * the year it starts (docs/calendar/decisions/0010-birthdays-as-built.md).
 */
export class BirthYearNotAllowed extends CalendarError {
  override readonly name = "BirthYearNotAllowed";
}

/** A member who can't take part: none on the calendar, removed, unknown, or anyone else on a private event. */
export class ParticipantNotAllowed extends CalendarError {
  override readonly name = "ParticipantNotAllowed";
}

/** The event is shared already, and a shared event stays shared. */
export class EventAlreadyShared extends CalendarError {
  override readonly name = "EventAlreadyShared";
  constructor() {
    super("The event is shared already.");
  }
}

/**
 * An event's fields the contract's schemas can't check alone: a time that doesn't fit `allDay`, an
 * unknown zone, a repeat ending before it starts, or a scope without an occurrence.
 */
export class InvalidEvent extends CalendarError {
  override readonly name = "InvalidEvent";
}

/** A reminder choice the rules refuse: a time not offered, more than 3, or one twice. */
export class InvalidReminderChoice extends CalendarError {
  override readonly name = "InvalidReminderChoice";
}
