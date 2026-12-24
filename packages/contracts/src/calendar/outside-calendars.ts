import { z } from "zod";
import { memberColours } from "../accounts.ts";
import { defineRoute, noContent } from "../route.ts";
import { CALENDAR_MODULE_KEY, eventParticipantSchema } from "./routes.ts";

// Outside calendars: another service's calendar, such as a school's or public holidays, shown by
// its iCal link (docs/calendar/decisions/0014-outside-calendars.md).

export const OUTSIDE_CALENDAR_NAME_MAX_LENGTH = 60;
export const OUTSIDE_CALENDAR_LINK_MAX_LENGTH = 2000;
/** The most outside calendars a family has, private ones included. */
export const OUTSIDE_CALENDARS_MAX = 20;

export const outsideCalendarIdSchema = z.uuid().describe("The outside calendar's id.");

export const outsideCalendarNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(OUTSIDE_CALENDAR_NAME_MAX_LENGTH)
  .describe("The outside calendar's name, 1–60 characters once trimmed.");

export const outsideCalendarColourSchema = z
  .enum(memberColours)
  .describe("The colour its events show in.");
export type OutsideCalendarColour = z.infer<typeof outsideCalendarColourSchema>;

export const outsideCalendarLinkSchema = z
  .string()
  .trim()
  .min(1)
  .max(OUTSIDE_CALENDAR_LINK_MAX_LENGTH)
  .describe(
    "The calendar's iCal link, `https://` or `webcal://`, without a user name or password in it. It is kept encrypted and no answer ever holds it.",
  );

/** Why an outside calendar's last refresh failed. */
export const outsideCalendarErrors = [
  /** The link, or a redirect of it, leads to an address the server doesn't fetch from. */
  "address-not-allowed",
  /** The host has no address, or no connection to it could be made. */
  "unreachable",
  "timed-out",
  "too-many-redirects",
  /** The other server wants a sign-in or refuses the link: 401 or 403. */
  "access-denied",
  /** Nothing is at the link any more: 404 or 410. */
  "not-found",
  /** Any other answer that isn't a file. */
  "unexpected-answer",
  "file-too-large",
  "not-a-calendar",
  "too-many-events",
  "too-many-occurrences",
  /** Working out the file's events took longer than allowed. */
  "reading-timed-out",
  "reading-failed",
  /** The kept link can't be opened, such as after the secret key changed; paste it again. */
  "link-unreadable",
] as const;
export const outsideCalendarErrorSchema = z
  .enum(outsideCalendarErrors)
  .describe(
    "Why the last refresh failed: `address-not-allowed` (a private address no admin allowed), `unreachable`, `timed-out`, `too-many-redirects`, `access-denied`, `not-found`, `unexpected-answer`, `file-too-large` (over 5 MB), `not-a-calendar`, `too-many-events` (over 5,000), `too-many-occurrences` (over 20,000 in the range shown), `reading-timed-out`, `reading-failed` or `link-unreadable` (paste the link again).",
  );
export type OutsideCalendarError = z.infer<typeof outsideCalendarErrorSchema>;

export const outsideCalendarSchema = z
  .strictObject({
    id: outsideCalendarIdSchema,
    name: z.string().describe("The outside calendar's name."),
    colour: outsideCalendarColourSchema,
    private: z.boolean().describe("Whether only its owner sees it and its events."),
    hidden: z
      .boolean()
      .describe("Whether the caller hides it, which changes nothing for anyone else."),
    owner: eventParticipantSchema.describe("The member who added it, removed or not."),
    lastUpdatedAt: z.iso
      .datetime()
      .nullable()
      .describe(
        "When a refresh last succeeded, changed or not; null until the first one. Its events are as they were then.",
      ),
    error: outsideCalendarErrorSchema
      .nullable()
      .describe(
        "Why the last refresh failed; null when it succeeded or none has ended yet. The events of the last good one stay.",
      ),
    skippedEvents: z
      .number()
      .int()
      .min(0)
      .describe("How many events of the file couldn't be read, so they aren't shown."),
    refreshing: z.boolean().describe("Whether a refresh is running or waiting for its turn."),
  })
  .describe("An outside calendar, never with its link.");
export type OutsideCalendar = z.infer<typeof outsideCalendarSchema>;

export const outsideCalendarListSchema = z
  .strictObject({
    calendars: z.array(outsideCalendarSchema).describe("The calendars, by name."),
  })
  .describe("The outside calendars the caller sees.");
export type OutsideCalendarList = z.infer<typeof outsideCalendarListSchema>;

export const addOutsideCalendarSchema = z
  .strictObject({
    link: outsideCalendarLinkSchema,
    name: outsideCalendarNameSchema,
    colour: outsideCalendarColourSchema,
    private: z
      .boolean()
      .optional()
      .describe("Whether only the caller sees it; shared with the family when left out."),
  })
  .describe("The outside calendar to add.");
export type AddOutsideCalendar = z.infer<typeof addOutsideCalendarSchema>;

export const changeOutsideCalendarSchema = z
  .strictObject({
    name: outsideCalendarNameSchema.optional(),
    colour: outsideCalendarColourSchema.optional(),
    link: outsideCalendarLinkSchema
      .optional()
      .describe("A new link in place of the old one, fetched at once."),
  })
  .describe("What changes; a field left out stays as it is.");
export type ChangeOutsideCalendar = z.infer<typeof changeOutsideCalendarSchema>;

export const hideOutsideCalendarSchema = z
  .strictObject({ hidden: z.boolean().describe("`true` to hide it, `false` to show it.") })
  .describe("Whether the caller hides the calendar.");
export type HideOutsideCalendar = z.infer<typeof hideOutsideCalendarSchema>;

const calendarParams = z.strictObject({ calendarId: outsideCalendarIdSchema });

export const outsideCalendarRoutes = {
  listOutsideCalendars: defineRoute({
    method: "get",
    path: "/api/v1/calendar/outside-calendars",
    operationId: "listOutsideCalendars",
    description:
      "Lists the outside calendars the caller sees: the shared ones and their own private ones, hidden ones too.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: { 200: outsideCalendarListSchema },
  }),
  addOutsideCalendar: defineRoute({
    method: "post",
    path: "/api/v1/calendar/outside-calendars",
    operationId: "addOutsideCalendar",
    description:
      "Adds an outside calendar by its iCal link and starts its first refresh, whose result the list gives. A link that isn't one the server fetches is `outside-calendar-link-not-allowed`; a family has at most 20, else `too-many-outside-calendars`.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { body: addOutsideCalendarSchema },
    responses: { 201: outsideCalendarSchema.describe("The calendar added, not fetched yet.") },
  }),
  changeOutsideCalendar: defineRoute({
    method: "patch",
    path: "/api/v1/calendar/outside-calendars/:calendarId",
    operationId: "changeOutsideCalendar",
    description:
      "Changes an outside calendar's name, colour or link. A new link is its owner's to give, or a Parent's or an admin's once the owner has left the family, else `forbidden`; its events stay until the new link's first good refresh.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: calendarParams, body: changeOutsideCalendarSchema },
    responses: { 200: outsideCalendarSchema.describe("The calendar as it is now.") },
  }),
  removeOutsideCalendar: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/outside-calendars/:calendarId",
    operationId: "removeOutsideCalendar",
    description:
      "Removes an outside calendar and its events for everyone; only its owner, a Parent or an admin may.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: calendarParams },
    responses: { 204: noContent("The outside calendar is removed.") },
  }),
  shareOutsideCalendar: defineRoute({
    method: "post",
    path: "/api/v1/calendar/outside-calendars/:calendarId/share",
    operationId: "shareOutsideCalendar",
    description:
      "Shares the caller's private outside calendar with everyone who sees the calendar; it is never made private again. A shared one stays as it is.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: calendarParams },
    responses: { 200: outsideCalendarSchema.describe("The calendar as it is now.") },
  }),
  refreshOutsideCalendar: defineRoute({
    method: "post",
    path: "/api/v1/calendar/outside-calendars/:calendarId/refresh",
    operationId: "refreshOutsideCalendar",
    description:
      "Refreshes an outside calendar now, in its turn; a live event tells when it ended. Too many for one calendar are `rate-limited`.",
    module: CALENDAR_MODULE_KEY,
    access: "edit",
    request: { params: calendarParams },
    responses: { 202: outsideCalendarSchema.describe("The calendar, waiting for its refresh.") },
  }),
  hideOutsideCalendar: defineRoute({
    method: "put",
    path: "/api/v1/calendar/outside-calendars/:calendarId/hidden",
    operationId: "hideOutsideCalendar",
    description: "Hides an outside calendar's events from the caller alone, or shows them again.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: calendarParams, body: hideOutsideCalendarSchema },
    responses: { 200: outsideCalendarSchema.describe("The calendar as the caller has it now.") },
  }),
} as const;
