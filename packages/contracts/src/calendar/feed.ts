import { z } from "zod";
import { binary, defineRoute, noContent } from "../route.ts";
import { CALENDAR_MODULE_KEY } from "./routes.ts";

/**
 * A feed link's token as its path carries it: `<public id>_<secret>`, with `.ics` after it or not
 * (docs/calendar/decisions/0013-ical-feed-as-built.md). Only its shape is checked here; a token of
 * the right shape that no link has is a 404, as an ended one is.
 */
export const feedTokenPattern = /^[a-z0-9]{12}_[A-Za-z0-9_-]{43}(\.ics)?$/;

const onlyTakingPartSchema = z
  .boolean()
  .describe("`true` for only the events the member takes part in, and every profile birthday.");

/** The member's own feed link as later reads give it: never its secret. */
export const calendarFeedLinkSchema = z
  .strictObject({
    onlyTakingPart: onlyTakingPartSchema,
    createdAt: z.iso.datetime().describe("When the link was made."),
    lastFetchedAt: z.iso
      .datetime()
      .nullable()
      .describe("When a calendar last fetched it, to the nearest 5 minutes; null if never."),
  })
  .describe("The caller's feed link, without its secret.");

export const calendarFeedLinkStatusSchema = z
  .strictObject({
    link: calendarFeedLinkSchema.nullable().describe("The caller's link, or null with none."),
  })
  .describe("Whether the caller has a feed link.");

/** A link just made: the one time its address, with the secret, is answered. */
export const madeCalendarFeedLinkSchema = z
  .strictObject({
    url: z.url().describe("The feed's address, with its secret: shown once, never again."),
    webcalUrl: z
      .string()
      .startsWith("webcal://")
      .describe("The same address as `webcal://`, which opens the phone's calendar to add it."),
    onlyTakingPart: onlyTakingPartSchema,
    createdAt: z.iso.datetime().describe("When the link was made."),
  })
  .describe("The feed link made, shown once.");

export const makeCalendarFeedLinkSchema = z
  .strictObject({ onlyTakingPart: onlyTakingPartSchema })
  .describe("What the new link holds.");

export const setCalendarFeedLinkSchema = z
  .strictObject({ onlyTakingPart: onlyTakingPartSchema })
  .describe("What the link holds from now on.");

/** A member's feed link as an admin sees it. */
export const memberCalendarFeedLinkSchema = z
  .strictObject({
    memberId: z.uuid().describe("The member whose link it is."),
    displayName: z.string().describe("The member's display name."),
    createdAt: z.iso.datetime().describe("When the link was made."),
    lastFetchedAt: z.iso
      .datetime()
      .nullable()
      .describe("When a calendar last fetched it, to the nearest 5 minutes; null if never."),
  })
  .describe("A member's feed link.");

export const memberCalendarFeedLinkListSchema = z
  .strictObject({
    links: z.array(memberCalendarFeedLinkSchema).describe("The members' links, by display name."),
  })
  .describe("Every member's feed link.");

const feedHeaders = z.object({
  etag: z.string().describe("The file's strong ETag: its contents' SHA-256, quoted."),
  "cache-control": z
    .literal("private, no-cache")
    .describe("Kept by the client alone, and checked again before each use."),
});

export const calendarFeedRoutes = {
  getCalendarFeed: defineRoute({
    method: "get",
    path: "/api/v1/calendar/feed/:token",
    operationId: "getCalendarFeed",
    description:
      "The member's read-only iCal feed (RFC 5545), for a phone's calendar, with no session: the secret in the path is the key. It holds the events the member may see, or with only-taking-part just those they take part in, and every profile birthday; repeats as RRULE, each timed event with its VTIMEZONE; no comments, reminders or participants; nothing that ended more than a year ago. `If-None-Match` with its ETag answers 304. An unknown, ended or malformed link is `not-found`, as is a member who may no longer see the calendar. Wrong links: 20 a minute per address, then that address is refused 15 minutes; a valid link: 60 fetches an hour; each over is `rate-limited` with `Retry-After`.",
    module: CALENDAR_MODULE_KEY,
    access: "secret-link",
    request: {
      params: z.strictObject({
        token: z
          .string()
          .describe("The link's token, `<public id>_<secret>`, with `.ics` after it or not."),
      }),
      headers: z.object({
        "if-none-match": z
          .string()
          .optional()
          .describe("ETags of copies the caller holds, or `*`; one matching answers 304."),
      }),
    },
    responses: {
      200: binary({ mediaType: "text/calendar", description: "The feed, an iCalendar file." }),
      304: noContent("The caller's copy is the feed."),
    },
    responseHeaders: {
      200: feedHeaders.extend({
        "content-disposition": z
          .literal('inline; filename="calendar.ics"')
          .describe("Shown in place, named calendar.ics."),
        "x-robots-tag": z.literal("noindex").describe("Kept out of search engines."),
      }),
      304: feedHeaders,
    },
  }),
  getMyCalendarFeedLink: defineRoute({
    method: "get",
    path: "/api/v1/calendar/feed-link",
    operationId: "getMyCalendarFeedLink",
    description:
      "Whether the caller has a feed link, when it was made and last fetched: never its address, which is shown only once.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: { 200: calendarFeedLinkStatusSchema },
  }),
  makeCalendarFeedLink: defineRoute({
    method: "post",
    path: "/api/v1/calendar/feed-link",
    operationId: "makeCalendarFeedLink",
    description:
      "Makes the caller a new feed link, ending their old one at once, and answers its address: the only time it is answered.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { body: makeCalendarFeedLinkSchema },
    responses: { 201: madeCalendarFeedLinkSchema },
  }),
  setMyCalendarFeedLink: defineRoute({
    method: "patch",
    path: "/api/v1/calendar/feed-link",
    operationId: "setMyCalendarFeedLink",
    description:
      "Sets whether the caller's feed holds only the events they take part in; the link stays. With no link, `not-found`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { body: setCalendarFeedLinkSchema },
    responses: { 200: calendarFeedLinkSchema },
  }),
  turnOffCalendarFeed: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/feed-link",
    operationId: "turnOffCalendarFeed",
    description:
      "Ends the caller's feed link at once, with no new one. With none, nothing changes.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: { 204: noContent("The caller has no feed link.") },
  }),
  listCalendarFeedLinks: defineRoute({
    method: "get",
    path: "/api/v1/calendar/feed-links",
    operationId: "listCalendarFeedLinks",
    description:
      "Lists every member's feed link, without its address; only an admin may, anyone else is `forbidden`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    responses: { 200: memberCalendarFeedLinkListSchema },
  }),
  endMemberCalendarFeedLink: defineRoute({
    method: "delete",
    path: "/api/v1/calendar/feed-links/:memberId",
    operationId: "endMemberCalendarFeedLink",
    description:
      "Ends a member's feed link at once; only an admin may, anyone else is `forbidden`. A member with no link is `not-found`.",
    module: CALENDAR_MODULE_KEY,
    access: "view",
    request: { params: z.strictObject({ memberId: z.uuid().describe("The member's id.") }) },
    responses: { 204: noContent("The member's link is ended.") },
  }),
} as const;

export type CalendarFeedLink = z.infer<typeof calendarFeedLinkSchema>;
export type CalendarFeedLinkStatus = z.infer<typeof calendarFeedLinkStatusSchema>;
export type MadeCalendarFeedLink = z.infer<typeof madeCalendarFeedLinkSchema>;
export type MakeCalendarFeedLink = z.infer<typeof makeCalendarFeedLinkSchema>;
export type SetCalendarFeedLink = z.infer<typeof setCalendarFeedLinkSchema>;
export type MemberCalendarFeedLink = z.infer<typeof memberCalendarFeedLinkSchema>;
export type MemberCalendarFeedLinkList = z.infer<typeof memberCalendarFeedLinkListSchema>;
