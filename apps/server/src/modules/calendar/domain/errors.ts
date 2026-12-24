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

/** A cursor no page of a search gave. */
export class InvalidSearchCursor extends CalendarError {
  override readonly name = "InvalidSearchCursor";
  constructor() {
    super("The cursor isn't one a page gave.");
  }
}

/**
 * A place link the saver may not open: its module off or not theirs to see, or the item gone or
 * another's (docs/modules/decisions/0017-links-as-built.md).
 */
export class PlaceLinkNotAvailable extends CalendarError {
  override readonly name = "PlaceLinkNotAvailable";
  constructor() {
    super("The place's link isn't one you may open.");
  }
}

/** A reminder choice the rules refuse: a time not offered, more than 3, or one twice. */
export class InvalidReminderChoice extends CalendarError {
  override readonly name = "InvalidReminderChoice";
}

/** A comment's body the rules refuse: empty once trimmed, or over 2000 characters. */
export class InvalidComment extends CalendarError {
  override readonly name = "InvalidComment";
}

/**
 * No comment with the id on the event, or the event isn't one the caller sees, so no answer tells
 * which comments exist.
 */
export class CommentNotFound extends CalendarError {
  override readonly name = "CommentNotFound";
  constructor() {
    super("There is no such comment.");
  }
}

/** Only a comment's author, a Parent or an admin deletes it. */
export class CommentDeleteNotAllowed extends CalendarError {
  override readonly name = "CommentDeleteNotAllowed";
  constructor() {
    super("You may not delete this comment.");
  }
}

/** A comment mentions an id that isn't a member of the family; a removed member still is one. */
export class UnknownMention extends CalendarError {
  override readonly name = "UnknownMention";
  constructor() {
    super("The comment mentions someone who isn't a member of the family.");
  }
}

/**
 * No feed link: the caller has none, or a feed's token is unknown, ended, malformed or of a member
 * who may no longer see the calendar. Each answers alike, so no answer tells which links exist
 * (docs/calendar/decisions/0013-ical-feed-as-built.md).
 */
export class FeedLinkNotFound extends CalendarError {
  override readonly name = "FeedLinkNotFound";
  constructor() {
    super("There is no such feed link.");
  }
}

/** Only an admin lists the family's feed links or ends another member's. */
export class FeedLinksAdminOnly extends CalendarError {
  override readonly name = "FeedLinksAdminOnly";
  constructor() {
    super("Only an admin may manage the family's feed links.");
  }
}

/** Too many feed requests: wrong links from one address, or fetches of one link. */
export class FeedRequestsLimited extends CalendarError {
  override readonly name = "FeedRequestsLimited";
  /** How long until the caller may ask again. */
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("Too many feed requests. Try again later.");
    this.retryAfterMs = retryAfterMs;
  }
}

/** No outside calendar with the id that the caller may see; another member's private one neither. */
export class OutsideCalendarNotFound extends CalendarError {
  override readonly name = "OutsideCalendarNotFound";
  constructor() {
    super("There is no such outside calendar.");
  }
}

/** The caller sees the outside calendar but may not do this to it. */
export class OutsideCalendarActionNotAllowed extends CalendarError {
  override readonly name = "OutsideCalendarActionNotAllowed";
  constructor(action: "change" | "replace the link of" | "remove" | "share" | "refresh" | "add") {
    super(`You may not ${action} this outside calendar.`);
  }
}

/** The server doesn't fetch the link; the message never holds it, as it may be a secret. */
export class OutsideCalendarLinkNotAllowed extends CalendarError {
  override readonly name = "OutsideCalendarLinkNotAllowed";
  constructor() {
    super(
      "The link must start with https:// or webcal:// and hold no user name, password or port, unless an admin allowed its host.",
    );
  }
}

/** The family has the most outside calendars it can, other members' private ones included. */
export class TooManyOutsideCalendars extends CalendarError {
  override readonly name = "TooManyOutsideCalendars";
  constructor(most: number) {
    super(`The family has ${most} outside calendars, the most it can.`);
  }
}

/** Too many refreshes asked of one outside calendar. */
export class OutsideCalendarRefreshesLimited extends CalendarError {
  override readonly name = "OutsideCalendarRefreshesLimited";
  /** How long until it may be asked again. */
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("This outside calendar was refreshed too often. Try again later.");
    this.retryAfterMs = retryAfterMs;
  }
}
