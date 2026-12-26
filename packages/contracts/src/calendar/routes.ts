import { z } from "zod";
import { timeZoneSchema } from "../family-settings.ts";
import { resolvedLinkSchema, storedLinkSchema } from "../links.ts";
import { madeThroughFields } from "../made-through.ts";
import { repeatSchema } from "../repeat.ts";
import { defineRoute, noContent } from "../route.ts";
import { searchCursorSchema, searchPageFields, searchQuerySchema } from "../search.ts";
import {
  calendarReminderSettingsSchema,
  ownRemindersSchema,
  setOwnRemindersSchema,
} from "./reminders.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const CALENDAR_MODULE_KEY = "calendar";

/** docs/calendar/decisions/0008-events-core-as-built.md: the limits of an event's texts. */
export const EVENT_TITLE_MAX_LENGTH = 120;
export const EVENT_DESCRIPTION_MAX_LENGTH = 2000;
export const EVENT_PLACE_MAX_LENGTH = 200;
/** The longest range one list of occurrences covers, in days. */
export const OCCURRENCE_RANGE_MAX_DAYS = 400;
/** docs/calendar/decisions/0010-birthdays-as-built.md: the earliest year of birth a Birthday event takes. */
export const EARLIEST_BIRTH_YEAR = 1900;

export const calendarEventIdSchema = z.uuid().describe("The event's id.");
const memberIdSchema = z.uuid();

/** A fixed list (docs/calendar/decisions/0008-events-core-as-built.md), `event` by default. */
export const eventCategories = [
  "event",
  "birthday",
  "anniversary",
  "appointment",
  "sport",
  "meeting",
  "bill",
  "holiday",
  "other",
] as const;
export const eventCategorySchema = z
  .enum(eventCategories)
  .describe("The event's category, from a fixed list; `event` when not chosen.");
export type EventCategory = z.infer<typeof eventCategorySchema>;

export const eventTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(EVENT_TITLE_MAX_LENGTH)
  .describe("The event's title, 1–120 characters once trimmed.");

export const eventDescriptionSchema = z
  .string()
  .trim()
  .max(EVENT_DESCRIPTION_MAX_LENGTH)
  .describe("The event's description, at most 2000 characters once trimmed; empty for none.");

export const eventPlaceSchema = z
  .string()
  .trim()
  .max(EVENT_PLACE_MAX_LENGTH)
  .describe("Where the event is, at most 200 characters once trimmed; empty for none.");

/**
 * An event's place as a link to another module's item, such as one of the family's places
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md). An event has
 * a place written as text or a place link, never both.
 */
export const eventPlaceLinkSchema = storedLinkSchema
  .nullable()
  .describe(
    "Where the event is, as a link to an item such as one of the family's places; null for none. Never with a `place` text: both is `validation-failed`. One the caller can't open is `validation-failed` with the reason `link-not-available`.",
  );

const resolvedPlaceLinkSchema = resolvedLinkSchema
  .nullable()
  .describe("Its place as a link, resolved for the caller; null when its place is text or none.");

/** `YYYY-MM-DD` for an all-day event, `YYYY-MM-DDTHH:mm` for a timed one, on the event's wall clock. */
export const localDateTimePattern = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
export const localDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const eventLocalTimeSchema = z
  .string()
  .refine((value) => localDatePattern.test(value) || localDateTimePattern.test(value), {
    message: "Expected YYYY-MM-DD or YYYY-MM-DDTHH:mm.",
  })
  .describe(
    "A time on the event's own wall clock: `YYYY-MM-DD` for an all-day event, `YYYY-MM-DDTHH:mm` for a timed one.",
  );

/**
 * An occurrence's key: its original start on the event's wall clock, as `eventLocalTimeSchema`
 * gives it. A changed or moved occurrence keeps the key it had on the series' schedule.
 */
export const occurrenceKeySchema = eventLocalTimeSchema.describe(
  "An occurrence of a repeating event, by its original start on the event's wall clock.",
);

export const birthYearSchema = z
  .number()
  .int()
  .describe(
    "A Birthday event's year of birth, for its age; from 1900 to the year it starts, else `birth-year-not-allowed`.",
  );

const turnsSchema = z
  .number()
  .int()
  .min(1)
  .nullable()
  .describe("The age turned that day, when the year of birth is known; null otherwise.");

export const eventScopes = ["this", "following", "series"] as const;
export const eventScopeSchema = z
  .enum(eventScopes)
  .describe(
    "For a repeating event: `this` occurrence alone, `following`, this one and the ones after it, or the whole `series`; a non-repeating event ignores it.",
  );
export type EventScope = z.infer<typeof eventScopeSchema>;

export const eventParticipantSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
    removed: z.boolean().describe("Whether the member was removed from the family."),
  })
  .describe("A member taking part in the event.");
export type EventParticipant = z.infer<typeof eventParticipantSchema>;

const timeFields = {
  allDay: z.boolean().describe("Whether the event takes whole days, from `start` to `end`."),
  start: eventLocalTimeSchema.describe("When it starts, on the event's wall clock."),
  end: eventLocalTimeSchema.describe(
    "When it ends, on the event's wall clock; for an all-day event its last day.",
  ),
  timeZone: timeZoneSchema
    .nullable()
    .describe("The IANA zone the event's times are in; null for an all-day event."),
  startsAt: z.iso
    .datetime()
    .nullable()
    .describe("The moment it starts; null for an all-day event, which is dates everywhere."),
  endsAt: z.iso.datetime().nullable().describe("The moment it ends; null for an all-day event."),
};

export const calendarEventSchema = z
  .strictObject({
    id: calendarEventIdSchema,
    occurrence: occurrenceKeySchema
      .nullable()
      .describe("The occurrence shown, by its key; null for an event that doesn't repeat."),
    title: z.string().describe("The event's title."),
    description: z.string().describe("The event's description; empty for none."),
    place: z.string().describe("Where the event is, as text; empty for none or a place link."),
    placeLink: resolvedPlaceLinkSchema,
    category: eventCategorySchema,
    private: z
      .boolean()
      .describe("Whether only its owner sees the event; nobody else takes part in a private one."),
    ownerId: memberIdSchema.describe("The member who made the event."),
    participants: z
      .array(eventParticipantSchema)
      .describe("The members taking part, by display name."),
    ...timeFields,
    repeat: repeatSchema
      .nullable()
      .describe("How the event's series repeats, or null for an event that doesn't repeat."),
    changed: z.boolean().describe("Whether this occurrence was changed apart from its series."),
    birthYear: birthYearSchema
      .nullable()
      .describe("A Birthday event's year of birth; null for none."),
    createdAt: z.iso.datetime().describe("When the event was made."),
    updatedAt: z.iso.datetime().describe("When the event was last changed."),
    ...madeThroughFields,
  })
  .describe("An event, at one of its occurrences when it repeats.");
export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const calendarOccurrenceSchema = z
  .strictObject({
    kind: z.literal("event").describe("An event made in the calendar."),
    eventId: calendarEventIdSchema,
    occurrence: occurrenceKeySchema
      .nullable()
      .describe("The occurrence's key; null for an event that doesn't repeat."),
    title: z.string().describe("The event's title."),
    place: z.string().describe("Where the event is, as text; empty for none or a place link."),
    placeLink: resolvedPlaceLinkSchema,
    category: eventCategorySchema,
    private: z.boolean().describe("Whether only its owner sees the event."),
    ownerId: memberIdSchema.describe("The member who made the event."),
    participantIds: z.array(memberIdSchema).describe("The members taking part."),
    repeats: z.boolean().describe("Whether the event repeats."),
    ...timeFields,
    turns: turnsSchema.describe(
      "On a Birthday event, the age turned that day when its year of birth is known; null otherwise.",
    ),
  })
  .describe("One occurrence of an event in the range.");
export type CalendarOccurrence = z.infer<typeof calendarOccurrenceSchema>;

export const calendarBirthdayItemSchema = z
  .strictObject({
    kind: z
      .literal("birthday")
      .describe("A member's profile birthday, shown by itself and changed only in the profile."),
    id: z.string().describe("The birthday's id, `birthday-<memberId>`, the same every year."),
    memberId: memberIdSchema.describe("The member whose birthday it is."),
    displayName: z.string().describe("The member's display name."),
    date: z.iso.date().describe("The day, `YYYY-MM-DD`, the same in every time zone."),
    allDay: z.literal(true).describe("A birthday takes the whole day."),
    start: z.iso.date().describe("The day, as an all-day event's start."),
    end: z.iso.date().describe("The day, as an all-day event's last day."),
    turns: turnsSchema,
  })
  .describe("A member's profile birthday in the range.");
export type CalendarBirthdayItem = z.infer<typeof calendarBirthdayItemSchema>;

export const outsideOccurrenceSchema = z
  .strictObject({
    kind: z
      .literal("outside")
      .describe("An event of an outside calendar: only shown, and changed only there."),
    id: z
      .string()
      .describe(
        "Tells the answer's outside occurrences apart; it changes as the calendar updates.",
      ),
    calendarId: z.uuid().describe("The outside calendar it is from."),
    title: z.string().describe("The event's title; empty when the outside calendar gives none."),
    place: z.string().describe("Where the event is; empty for none."),
    description: z.string().describe("The event's description, as plain text; empty for none."),
    allDay: timeFields.allDay,
    start: eventLocalTimeSchema.describe("When it starts, on the wall clock of `timeZone`."),
    end: eventLocalTimeSchema.describe(
      "When it ends, on the wall clock of `timeZone`; for an all-day event its last day.",
    ),
    timeZone: timeZoneSchema
      .nullable()
      .describe("The zone the range's days are cut in; null for an all-day event."),
    startsAt: timeFields.startsAt,
    endsAt: timeFields.endsAt,
  })
  .describe("One occurrence of an outside calendar's event in the range.");
export type OutsideOccurrence = z.infer<typeof outsideOccurrenceSchema>;

export const calendarOccurrenceItemSchema = z
  .discriminatedUnion("kind", [
    calendarOccurrenceSchema,
    calendarBirthdayItemSchema,
    outsideOccurrenceSchema,
  ])
  .describe(
    "An occurrence of an event, a member's profile birthday or, only when asked for, an occurrence of an outside calendar's event.",
  );
export type CalendarOccurrenceItem = z.infer<typeof calendarOccurrenceItemSchema>;

export const calendarOccurrenceListSchema = z
  .strictObject({
    occurrences: z
      .array(calendarOccurrenceItemSchema)
      .describe(
        "The occurrences and profile birthdays in the range, by start; all-day ones first on their day.",
      ),
  })
  .describe("The occurrences of a range.");
export type CalendarOccurrenceList = z.infer<typeof calendarOccurrenceListSchema>;

export const upcomingBirthdaySchema = z
  .discriminatedUnion("source", [
    z
      .strictObject({
        source: z.literal("profile").describe("A member's profile birthday."),
        id: z.string().describe("The birthday's id, `birthday-<memberId>`."),
        memberId: memberIdSchema.describe("The member whose birthday it is."),
        displayName: z.string().describe("The member's display name."),
        date: z.iso.date().describe("The day, `YYYY-MM-DD`."),
        turns: turnsSchema,
      })
      .describe("A member's profile birthday."),
    z
      .strictObject({
        source: z.literal("event").describe("A Birthday event made in the calendar."),
        eventId: calendarEventIdSchema,
        occurrence: occurrenceKeySchema
          .nullable()
          .describe("The occurrence's key; null for an event that doesn't repeat."),
        title: z.string().describe("The event's title."),
        date: z.iso.date().describe("The day, `YYYY-MM-DD`."),
        turns: turnsSchema,
      })
      .describe("An occurrence of a Birthday event the caller sees."),
  ])
  .describe("A birthday in the range.");
export type UpcomingBirthday = z.infer<typeof upcomingBirthdaySchema>;

export const calendarParticipantSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
  })
  .describe("A member who may take part in an event.");
export type CalendarParticipant = z.infer<typeof calendarParticipantSchema>;

const participantIdsSchema = z
  .array(memberIdSchema)
  .max(100)
  .refine((ids) => new Set(ids).size === ids.length, { message: "A member is named twice." });

export const createCalendarEventSchema = z
  .strictObject({
    title: eventTitleSchema,
    description: eventDescriptionSchema.optional(),
    place: eventPlaceSchema.optional(),
    placeLink: eventPlaceLinkSchema.optional(),
    category: eventCategorySchema.optional(),
    allDay: z.boolean().describe("Whether the event takes whole days."),
    start: eventLocalTimeSchema,
    end: eventLocalTimeSchema,
    timeZone: timeZoneSchema
      .optional()
      .describe("A timed event's IANA zone; the family's when left out. Not for an all-day event."),
    participants: participantIdsSchema
      .optional()
      .describe(
        "The members taking part, each with view or edit on the calendar; none by default. A private event's only participant may be its owner.",
      ),
    private: z
      .boolean()
      .optional()
      .describe("Whether only the caller sees the event; shared when left out."),
    repeat: repeatSchema
      .nullable()
      .optional()
      .describe(
        "How the event repeats, or null for not at all, the default. A weekly rule's weekdays include the start's, and a monthly rule's day is the start's.",
      ),
    birthYear: birthYearSchema
      .nullable()
      .optional()
      .describe("A Birthday event's year of birth; none when left out or null."),
  })
  .describe("The new event.");
export type CreateCalendarEvent = z.infer<typeof createCalendarEventSchema>;

export const calendarEventChangesSchema = z
  .strictObject({
    title: eventTitleSchema.optional(),
    description: eventDescriptionSchema.optional(),
    place: eventPlaceSchema.optional(),
    placeLink: eventPlaceLinkSchema.optional(),
    category: eventCategorySchema.optional(),
    allDay: z.boolean().optional().describe("Whether the event takes whole days."),
    start: eventLocalTimeSchema.optional(),
    end: eventLocalTimeSchema.optional(),
    timeZone: timeZoneSchema
      .optional()
      .describe("A timed event's IANA zone; ignored for an all-day event."),
    participants: participantIdsSchema
      .optional()
      .describe("Replaces the members taking part, each with view or edit on the calendar."),
    repeat: repeatSchema
      .nullable()
      .optional()
      .describe(
        "How the series repeats from here on, or null to stop it; not for one occurrence alone.",
      ),
    birthYear: birthYearSchema
      .nullable()
      .optional()
      .describe(
        "A Birthday event's year of birth, or null for none; the series', not one occurrence's. An event that stops being a Birthday drops it.",
      ),
  })
  .describe(
    "What changes; a field left out stays as it is. A private event becomes shared only through sharing it.",
  );
export type CalendarEventChanges = z.infer<typeof calendarEventChangesSchema>;

export const changeCalendarEventSchema = z
  .strictObject({
    scope: eventScopeSchema.optional(),
    occurrence: occurrenceKeySchema
      .optional()
      .describe(
        "The occurrence changed, by its key; needed for `this` and `following`. With `series`, the times changed are this occurrence's, and the series moves with it; without it, they are the series' first occurrence's.",
      ),
    changes: calendarEventChangesSchema,
  })
  .describe("A change to an event, one of its occurrences, or the ones from it on.");
export type ChangeCalendarEvent = z.infer<typeof changeCalendarEventSchema>;

export const calendarCommentIdSchema = z.uuid().describe("The comment's id.");

export const calendarCommentSchema = z
  .strictObject({
    id: calendarCommentIdSchema,
    eventId: calendarEventIdSchema.describe("The event or series the comment is on."),
    occurrence: occurrenceKeySchema
      .nullable()
      .describe(
        "The changed occurrence the comment is on, by its key; null for one on the event or series, which every occurrence not changed apart shows.",
      ),
    authorId: memberIdSchema.describe("The member who wrote it, removed or not."),
    body: z
      .string()
      .describe("The comment's plain text; a mention is the token `<@memberId>`, never the name."),
    createdAt: z.iso.datetime().describe("When it was written."),
  })
  .describe("A comment on an event.");
export type CalendarComment = z.infer<typeof calendarCommentSchema>;

export const calendarCommentListSchema = z
  .strictObject({
    comments: z
      .array(calendarCommentSchema)
      .describe("The comments of the occurrence's event row, oldest first."),
  })
  .describe("An event's comments.");
export type CalendarCommentList = z.infer<typeof calendarCommentListSchema>;

// The body's rule (`commentBodySchema`) is checked by the server's domain, answering 422 rather
// than the schemas' 400, as an unknown mention in it does.
export const addCalendarCommentSchema = z
  .strictObject({
    body: z
      .string()
      .describe(
        "The comment's plain text, 1–2000 characters once trimmed, else 422 `validation-failed`; a mention is the token `<@memberId>`.",
      ),
  })
  .describe("The new comment.");
export type AddCalendarComment = z.infer<typeof addCalendarCommentSchema>;

const eventParams = z.strictObject({ eventId: calendarEventIdSchema });
const commentParams = z.strictObject({
  eventId: calendarEventIdSchema,
  commentId: calendarCommentIdSchema,
});
const occurrenceQuery = z
  .strictObject({ occurrence: occurrenceKeySchema.optional() })
  .describe("Which occurrence of a repeating event; its first when left out.");

/** Events, repeats, time zones and who may do what (docs/calendar/spec.md), part 5.3's base. */
export const calendarRoutes = {
  listCalendarOccurrences: defineRoute({
    method: "get",
    path: "/api/v1/calendar/occurrences",
    operationId: "listCalendarOccurrences",
    description:
      "Lists the occurrences of the events the caller sees that overlap the days `from` to `to`, at most 400 days, the days cut in `timeZone`. An integration session sees shared events only, and may not ask for `takingPart` or `outside`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    openToConnections: true,
    request: {
      query: z
        .strictObject({
          from: z.iso.date().describe("The first day, `YYYY-MM-DD`."),
          to: z.iso.date().describe("The last day, `YYYY-MM-DD`, not before `from`."),
          timeZone: timeZoneSchema
            .optional()
            .describe("The zone the days are cut in; the family's when left out."),
          takingPart: z
            .enum(["true", "false"])
            .optional()
            .describe("`true` for only the events the caller takes part in."),
          outside: z
            .enum(["true", "false"])
            .optional()
            .describe(
              "`true` to add the events of the outside calendars the caller sees and doesn't hide, from 1 year back to 2 years ahead; none with `takingPart`. Left out, no item has the kind `outside`.",
            ),
        })
        .describe("The range and filter."),
    },
    responses: { 200: calendarOccurrenceListSchema },
  }),
  searchCalendarEvents: defineRoute({
    method: "get",
    path: "/api/v1/calendar/search",
    operationId: "searchCalendarEvents",
    description:
      "Finds the events the caller sees, past and future, by title, description and place, 50 a page. An event that repeats is found once, at its current or next occurrence, or its last when it has ended; an occurrence renamed apart from its series is found by its own text. Events not over yet come first, the soonest first, then past ones, the latest first. Members' profile birthdays aren't searched.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({ query: searchQuerySchema, cursor: searchCursorSchema.optional() })
        .describe("What to find, and which page."),
    },
    responses: {
      200: z
        .strictObject({
          occurrences: z
            .array(calendarOccurrenceSchema)
            .describe("Up to 50 events found, each at one of its occurrences when it repeats."),
          ...searchPageFields,
        })
        .describe("One page of the events found."),
    },
  }),
  listUpcomingBirthdays: defineRoute({
    method: "get",
    path: "/api/v1/calendar/birthdays",
    operationId: "listUpcomingBirthdays",
    description:
      "Lists the birthdays on the days `from` to `to`, at most 400 days, by date then name: every member's profile birthday, and the occurrences of the Birthday events the caller sees.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({
          from: z.iso.date().describe("The first day, `YYYY-MM-DD`."),
          to: z.iso.date().describe("The last day, `YYYY-MM-DD`, not before `from`."),
        })
        .describe("The range."),
    },
    responses: {
      200: z
        .strictObject({
          birthdays: z.array(upcomingBirthdaySchema).describe("The birthdays, by date then name."),
        })
        .describe("The birthdays of a range."),
    },
  }),
  listCalendarParticipants: defineRoute({
    method: "get",
    path: "/api/v1/calendar/participants",
    operationId: "listCalendarParticipants",
    description:
      "Lists the members who may take part in an event: those with view or edit on the calendar.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          participants: z
            .array(calendarParticipantSchema)
            .describe("The members, by display name."),
        })
        .describe("The members who may take part."),
    },
  }),
  createCalendarEvent: defineRoute({
    method: "post",
    path: "/api/v1/calendar/events",
    operationId: "createCalendarEvent",
    description:
      "Makes an event owned by the caller. An end before the start is `event-ends-before-start`; a repeat not on the start's weekday or day `repeat-not-on-start`; a year of birth on an event that isn't a Birthday, or out of range, `birth-year-not-allowed`; a participant without view or edit, or anyone but the caller on a private event, `participant-not-allowed`.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { body: createCalendarEventSchema },
    responses: { 201: calendarEventSchema.describe("The event made, at its first occurrence.") },
  }),
  getCalendarEvent: defineRoute({
    method: "get",
    path: "/api/v1/calendar/events/:eventId",
    operationId: "getCalendarEvent",
    description:
      "Gives an event at one occurrence; another member's private event, or a key off its schedule, is `not-found`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    openToConnections: true,
    request: { params: eventParams, query: occurrenceQuery },
    responses: { 200: calendarEventSchema },
  }),
  changeCalendarEvent: defineRoute({
    method: "patch",
    path: "/api/v1/calendar/events/:eventId",
    operationId: "changeCalendarEvent",
    description:
      "Changes an event, one occurrence, the ones from an occurrence on, or the series. Answers the event to open: for `following`, the new series at its first occurrence.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: eventParams, body: changeCalendarEventSchema },
    responses: {
      200: calendarEventSchema.describe("The event as it is now, at the occurrence to open."),
    },
  }),
  deleteCalendarEvent: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/events/:eventId",
    operationId: "deleteCalendarEvent",
    description:
      "Deletes an event, one occurrence, the ones from an occurrence on, or the series; only its owner, a Parent or an admin may.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: {
      params: eventParams,
      query: z
        .strictObject({
          scope: eventScopeSchema.optional(),
          occurrence: occurrenceKeySchema
            .optional()
            .describe("The occurrence deleted, by its key; needed for `this` and `following`."),
        })
        .describe("What to delete; the whole event when left out."),
    },
    responses: { 204: noContent("The event, occurrence or occurrences are deleted.") },
  }),
  shareCalendarEvent: defineRoute({
    method: "post",
    path: "/api/v1/calendar/events/:eventId/share",
    operationId: "shareCalendarEvent",
    description:
      "Shares the caller's private event with everyone who sees the calendar; it is never made private again. A shared event is `event-already-shared`.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: eventParams },
    responses: { 200: calendarEventSchema.describe("The event as it is now.") },
  }),
  getCalendarReminderSettings: defineRoute({
    method: "get",
    path: "/api/v1/calendar/reminder-settings",
    operationId: "getCalendarReminderSettings",
    description:
      "Gives the caller's default calendar reminders; until they change them, 1 hour before a timed event, the day before at 18:00 for an all-day one, and on the day at 08:00 for a birthday.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: { 200: calendarReminderSettingsSchema },
  }),
  setCalendarReminderSettings: defineRoute({
    method: "put",
    path: "/api/v1/calendar/reminder-settings",
    operationId: "setCalendarReminderSettings",
    description:
      "Saves the caller's default calendar reminders and re-times their reminders of every event and birthday. A time not offered is `validation-failed`. Not audited.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { body: calendarReminderSettingsSchema },
    responses: { 200: calendarReminderSettingsSchema.describe("The settings as they are now.") },
  }),
  getMyEventReminders: defineRoute({
    method: "get",
    path: "/api/v1/calendar/events/:eventId/my-reminders",
    operationId: "getMyEventReminders",
    description:
      "Gives the caller's own reminders on an event and the reminders they get at one occurrence; another member's private event is `not-found`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: eventParams, query: occurrenceQuery },
    responses: { 200: ownRemindersSchema },
  }),
  setMyEventReminders: defineRoute({
    method: "put",
    path: "/api/v1/calendar/events/:eventId/my-reminders",
    operationId: "setMyEventReminders",
    description:
      "Sets the caller's own reminders on an event, for every repeat of it: up to 3, or none to turn them off. Only the caller's own are changed. Not audited.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: eventParams, query: occurrenceQuery, body: setOwnRemindersSchema },
    responses: { 200: ownRemindersSchema.describe("The caller's reminders as they are now.") },
  }),
  resetMyEventReminders: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/events/:eventId/my-reminders",
    operationId: "resetMyEventReminders",
    description: "Takes the caller back to their default reminders on an event. Not audited.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: eventParams, query: occurrenceQuery },
    responses: { 200: ownRemindersSchema.describe("The caller's reminders as they are now.") },
  }),
  listCalendarEventComments: defineRoute({
    method: "get",
    path: "/api/v1/calendar/events/:eventId/comments",
    operationId: "listCalendarEventComments",
    description:
      "Lists the comments an occurrence shows, oldest first, all at once: a changed occurrence's own, otherwise the event's or series'. Another member's private event, or a key off its schedule, is `not-found`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: eventParams, query: occurrenceQuery },
    responses: { 200: calendarCommentListSchema },
  }),
  addCalendarEventComment: defineRoute({
    method: "post",
    path: "/api/v1/calendar/events/:eventId/comments",
    operationId: "addCalendarEventComment",
    description:
      "Comments on the occurrence opened: on a changed occurrence its own row, otherwise the event or series. Each member mentioned with `<@memberId>` who can see the event is notified, never the author; an id that isn't a member of the family is `unknown-mention`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: eventParams, query: occurrenceQuery, body: addCalendarCommentSchema },
    responses: { 201: calendarCommentSchema.describe("The comment.") },
  }),
  deleteCalendarEventComment: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/events/:eventId/comments/:commentId",
    operationId: "deleteCalendarEventComment",
    description:
      "Deletes a comment on the event or one of its changed occurrences, and withdraws its mentions' notifications. Only its author, a Parent or an admin may; comments can't be changed.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: commentParams },
    responses: { 204: noContent("The comment is deleted.") },
  }),
} as const;
