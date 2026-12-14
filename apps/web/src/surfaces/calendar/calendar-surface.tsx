import { CALENDAR_MODULE_KEY, calendarEvents, type LiveEvent } from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { calendarEventQueryKey, occurrencesQueryKey } from "../../api/calendar.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { CalendarPage } from "./calendar-page.tsx";
import { validateCalendarSearch } from "./calendar-search.ts";
import { EventPage } from "./event-page.tsx";
import { NewEventPage } from "./new-event-page.tsx";
import { validateEventSearch, validateNewEventSearch } from "./paths.ts";

/**
 * The queries an event of the module makes out of date, each naming the calendar event it touched:
 * every list of occurrences, as any change may move one in, out of or within a range, and that
 * event at each of its occurrences. Its id is read through the live event's own schema, so a
 * malformed one refetches the lists alone rather than a made-up key.
 */
function eventQueries(definition: (typeof calendarEvents)[number]) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [occurrencesQueryKey, calendarEventQueryKey(parsed.data.eventId)]
      : [occurrencesQueryKey];
  };
}

/**
 * The calendar: its views at `/calendar?view=…&date=…`, a new event at `/calendar/new`, each event at
 * `/calendar/events/<id>?at=<occurrence>`.
 */
export const calendarSurface: WebSurface = {
  key: CALENDAR_MODULE_KEY,
  navLabelKey: `${CALENDAR_MODULE_KEY}:name`,
  navIcon: "calendar",
  routes: (parent) => {
    const calendarRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      validateSearch: validateCalendarSearch,
      component: CalendarRoute,
    });
    const newEventRoute = createRoute({
      getParentRoute: () => parent,
      path: "new",
      validateSearch: validateNewEventSearch,
      component: NewEventRoute,
    });
    function CalendarRoute(): ReactNode {
      return <CalendarPage search={calendarRoute.useSearch()} />;
    }
    function NewEventRoute(): ReactNode {
      return <NewEventPage search={newEventRoute.useSearch()} />;
    }
    const eventRoute = createRoute({
      getParentRoute: () => parent,
      path: "events/$eventId",
      validateSearch: validateEventSearch,
      component: EventRoute,
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function EventRoute(): ReactNode {
      const { eventId } = eventRoute.useParams();
      const { at } = eventRoute.useSearch();
      // Typed here, as the router's types know the platform's routes alone.
      const id: string = eventId;
      const occurrence: string | undefined = at;
      // Keyed by the occurrence, so an open form or a confirmation never carries over to another.
      return (
        <EventPage key={[id, occurrence ?? ""].join("/")} eventId={id} occurrence={occurrence} />
      );
    }
    return [calendarRoute, newEventRoute, eventRoute];
  },
  liveQueries: Object.fromEntries(
    calendarEvents.map((definition) => [definition.type, eventQueries(definition)]),
  ),
};
