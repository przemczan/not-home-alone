import { createHash } from "node:crypto";
import {
  calendarFeedRoutes,
  problemTypes,
  type CalendarFeedLink,
  type MadeCalendarFeedLink,
  type MemberCalendarFeedLink,
} from "@nothomealone/contracts";
import { etagMatches } from "../../../../platform/http/byte-range.ts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { clientAddressKey } from "../../../../platform/http/rate-limit.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type {
  FeedLinks,
  FeedLinkView,
  MadeFeedLink,
  MemberFeedLinkView,
} from "../../application/feed-links.ts";
import type { FetchFeed } from "../../application/fetch-feed.ts";
import type { Members } from "../../ports/members.ts";
import { answeringProblems } from "./problems.ts";

/**
 * Kept by the phone alone and checked again before each fetch: a feed changes whenever an event
 * does, and a recheck costs only a 304.
 */
const CACHE_CONTROL = "private, no-cache";

export interface FeedServices {
  readonly feedLinks: FeedLinks;
  readonly fetchFeed: FetchFeed;
}

/**
 * The feed's routes (docs/calendar/decisions/0013-ical-feed-as-built.md): the feed itself, answered
 * with no session to whoever holds its link, and the routes a member and an admin manage links by.
 */
export function feedRouteHandlers(
  services: FeedServices,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    moduleRoute(
      calendarFeedRoutes.getCalendarFeed,
      async ({ params, headers }, context, { request, reply }) => {
        const { linkId, feed } = await answeringProblems(() =>
          services.fetchFeed.execute({
            familyId: context.familyId,
            token: params.token,
            address: clientAddressKey(context.clientAddress),
          }),
        );
        // Never the token: its public id alone says which link it was.
        if (feed.zonesWithoutBlock.length > 0) {
          context.log.warn(
            { feedLinkId: linkId, zones: feed.zonesWithoutBlock },
            "A calendar feed went out with time zones that have no VTIMEZONE block",
          );
        }
        const body = Buffer.from(feed.body, "utf8");
        const etag = `"${createHash("sha256").update(body).digest("base64url")}"`;
        const validators = { etag, "cache-control": CACHE_CONTROL } as const;
        const ifNoneMatch = headers["if-none-match"];
        if (ifNoneMatch !== undefined && etagMatches(ifNoneMatch, etag, "weak")) {
          return { status: 304, headers: validators };
        }
        void reply.code(200).headers({
          ...validators,
          "content-type": "text/calendar; charset=utf-8",
          "content-disposition": 'inline; filename="calendar.ics"',
          "content-length": String(body.length),
          "x-robots-tag": "noindex",
        });
        return request.method === "HEAD" ? reply.send() : reply.send(body);
      },
    ),
    moduleRoute(calendarFeedRoutes.getMyCalendarFeedLink, async (_request, context) =>
      answeringProblems(() => {
        const link = services.feedLinks.readMine(actor(context));
        return { status: 200, body: { link: link === null ? null : linkBody(link) } };
      }),
    ),
    moduleRoute(calendarFeedRoutes.makeCalendarFeedLink, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: madeBody(services.feedLinks.make(actor(context), body.onlyTakingPart)),
      })),
    ),
    moduleRoute(calendarFeedRoutes.setMyCalendarFeedLink, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: linkBody(services.feedLinks.setOnlyTakingPart(actor(context), body.onlyTakingPart)),
      })),
    ),
    moduleRoute(calendarFeedRoutes.turnOffCalendarFeed, async (_request, context) =>
      answeringProblems(() => {
        services.feedLinks.turnOff(actor(context));
        return { status: 204 };
      }),
    ),
    moduleRoute(calendarFeedRoutes.listCalendarFeedLinks, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { links: services.feedLinks.list(actor(context)).map(memberLinkBody) },
      })),
    ),
    moduleRoute(calendarFeedRoutes.endMemberCalendarFeedLink, async ({ params }, context) =>
      answeringProblems(() => {
        services.feedLinks.endMember(actor(context), params.memberId);
        return { status: 204 };
      }),
    ),
  ];
}

/**
 * The signed-in member a link route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function linkBody(link: FeedLinkView): CalendarFeedLink {
  return {
    onlyTakingPart: link.onlyTakingPart,
    createdAt: link.createdAt.toISOString(),
    lastFetchedAt: link.lastFetchedAt?.toISOString() ?? null,
  };
}

function madeBody(made: MadeFeedLink): MadeCalendarFeedLink {
  return {
    url: made.url,
    webcalUrl: made.webcalUrl,
    onlyTakingPart: made.onlyTakingPart,
    createdAt: made.createdAt.toISOString(),
  };
}

function memberLinkBody(link: MemberFeedLinkView): MemberCalendarFeedLink {
  return {
    memberId: link.memberId,
    displayName: link.displayName,
    createdAt: link.createdAt.toISOString(),
    lastFetchedAt: link.lastFetchedAt?.toISOString() ?? null,
  };
}
