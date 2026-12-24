import {
  outsideCalendarRoutes,
  type OutsideCalendar as OutsideCalendarBody,
} from "@nothomealone/contracts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type {
  OutsideCalendars,
  ShownOutsideCalendar,
} from "../../application/outside-calendars.ts";
import type { Members } from "../../ports/members.ts";
import { callerOf } from "./caller.ts";
import { answeringProblems } from "./problems.ts";

/** The routes members manage outside calendars by (docs/calendar/decisions/0014-outside-calendars.md). */
export function outsideCalendarRouteHandlers(
  outsideCalendars: OutsideCalendars,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    moduleRoute(outsideCalendarRoutes.listOutsideCalendars, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { calendars: outsideCalendars.list(actor(context)).map(calendarBody) },
      })),
    ),
    moduleRoute(outsideCalendarRoutes.addOutsideCalendar, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: calendarBody(
          outsideCalendars.add(actor(context), {
            link: body.link,
            name: body.name,
            colour: body.colour,
            private: body.private ?? false,
          }),
        ),
      })),
    ),
    moduleRoute(outsideCalendarRoutes.changeOutsideCalendar, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: calendarBody(outsideCalendars.change(actor(context), params.calendarId, body)),
      })),
    ),
    moduleRoute(outsideCalendarRoutes.removeOutsideCalendar, async ({ params }, context) =>
      answeringProblems(() => {
        outsideCalendars.remove(actor(context), params.calendarId);
        return { status: 204 };
      }),
    ),
    moduleRoute(outsideCalendarRoutes.shareOutsideCalendar, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: calendarBody(outsideCalendars.share(actor(context), params.calendarId)),
      })),
    ),
    moduleRoute(outsideCalendarRoutes.refreshOutsideCalendar, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 202,
        body: calendarBody(outsideCalendars.refresh(actor(context), params.calendarId)),
      })),
    ),
    moduleRoute(outsideCalendarRoutes.hideOutsideCalendar, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: calendarBody(
          outsideCalendars.setHidden(actor(context), params.calendarId, body.hidden),
        ),
      })),
    ),
  ];
}

/** The calendar as the API gives it: never with its link, which may be a secret. */
function calendarBody(shown: ShownOutsideCalendar): OutsideCalendarBody {
  const { calendar, owner, hidden, refreshing } = shown;
  return {
    id: calendar.id,
    name: calendar.name,
    colour: calendar.colour,
    private: calendar.private,
    hidden,
    owner: {
      memberId: owner.memberId,
      displayName: owner.displayName,
      removed: owner.removed,
    },
    lastUpdatedAt: calendar.lastUpdatedAt?.toISOString() ?? null,
    error: calendar.lastError,
    skippedEvents: calendar.skippedEvents,
    refreshing,
  };
}
