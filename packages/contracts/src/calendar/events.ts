import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { outsideCalendarIdSchema } from "./outside-calendars.ts";
import { calendarCommentIdSchema, calendarEventIdSchema } from "./routes.ts";

/** An event was made. */
export const calendarEventCreatedEvent = defineLiveEvent("calendar.event-created", {
  eventId: calendarEventIdSchema,
});

/** An event, one of its occurrences or its series changed; splitting a series sends it for both. */
export const calendarEventChangedEvent = defineLiveEvent("calendar.event-changed", {
  eventId: calendarEventIdSchema,
});

/** An event was deleted, or one or more of its occurrences. */
export const calendarEventDeletedEvent = defineLiveEvent("calendar.event-deleted", {
  eventId: calendarEventIdSchema,
});

/** A private event was shared, so everyone who sees the calendar sees it now. */
export const calendarEventShownEvent = defineLiveEvent("calendar.event-shown", {
  eventId: calendarEventIdSchema,
});

/** A comment was added to an event or one of its changed occurrences. */
export const calendarCommentAddedEvent = defineLiveEvent("calendar.comment-added", {
  eventId: calendarEventIdSchema,
  commentId: calendarCommentIdSchema,
});

/** A comment was deleted from an event or one of its changed occurrences. */
export const calendarCommentDeletedEvent = defineLiveEvent("calendar.comment-deleted", {
  eventId: calendarEventIdSchema,
  commentId: calendarCommentIdSchema,
});

/**
 * An outside calendar was added, changed, refreshed or removed, or the member hid or showed it
 * (docs/calendar/decisions/0014-outside-calendars.md).
 */
export const outsideCalendarChangedEvent = defineLiveEvent("calendar.outside-calendar-changed", {
  calendarId: outsideCalendarIdSchema,
});

/** Every live event of the calendar; they carry ids only, and those of a private event or outside calendar reach its owner alone. */
export const calendarEvents = [
  calendarEventCreatedEvent,
  calendarEventChangedEvent,
  calendarEventDeletedEvent,
  calendarEventShownEvent,
  calendarCommentAddedEvent,
  calendarCommentDeletedEvent,
  outsideCalendarChangedEvent,
] as const;

export type CalendarLiveEvent = LiveEventPayload<(typeof calendarEvents)[number]>;
