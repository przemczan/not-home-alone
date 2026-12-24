import {
  CALENDAR_MODULE_KEY,
  calendarCommentAddedEvent,
  calendarCommentDeletedEvent,
  calendarEvents,
  outsideCalendarChangedEvent,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  birthdaysQueryKey,
  calendarEventQueryKey,
  eventCommentsQueryKey,
  occurrencesQueryKey,
  outsideCalendarsQueryKey,
} from "../../api/calendar.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { BirthdaysPage } from "./birthdays-page.tsx";
import { CalendarPage } from "./calendar-page.tsx";
import { validateCalendarSearch } from "./calendar-search.ts";
import { CalendarSettingsPage } from "./feed-settings-page.tsx";
import { EventPage } from "./event-page.tsx";
import { NewEventPage } from "./new-event-page.tsx";
import { newEventTarget, validateEventSearch, validateNewEventSearch } from "./paths.ts";
import { ReminderSettingsSection } from "./reminder-settings-section.tsx";
import { CalendarTodayCard } from "./today-card.tsx";

/**
 * The queries an event of the module makes out of date, each naming the calendar event it touched:
 * every list of occurrences and of birthdays, as any change may move one in, out of or within a
 * range, and that event at each of its occurrences. Its id is read through the live event's own
 * schema, so a malformed one refetches the lists alone rather than a made-up key.
 */
function eventQueries(
  definition: Exclude<(typeof calendarEvents)[number], typeof outsideCalendarChangedEvent>,
) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [occurrencesQueryKey, birthdaysQueryKey, calendarEventQueryKey(parsed.data.eventId)]
      : [occurrencesQueryKey, birthdaysQueryKey];
  };
}

/**
 * A comment was added to an event or deleted from it: that event's comments, at every occurrence,
 * as a series' comment shows at each one not changed apart. A malformed event refetches nothing,
 * as no list shows comments.
 */
function commentQueries(
  definition: typeof calendarCommentAddedEvent | typeof calendarCommentDeletedEvent,
) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success ? [eventCommentsQueryKey(parsed.data.eventId)] : [];
  };
}

/**
 * An outside calendar changed or its refresh ended: the outside calendars, and every list of
 * occurrences, as its events may be in any.
 */
const outsideCalendarQueries = (): readonly QueryKey[] => [
  outsideCalendarsQueryKey,
  occurrencesQueryKey,
];

const commentEvents = [calendarCommentAddedEvent, calendarCommentDeletedEvent] as const;

/**
 * The calendar: its views at `/calendar?view=…&date=…`, a new event at `/calendar/new`, each event at
 * `/calendar/events/<id>?at=<occurrence>`, the birthdays of the next 12 months at
 * `/calendar/birthdays`, and the settings, with the outside calendars and the phone calendar feed,
 * at `/calendar/settings`.
 */
export const calendarSurface: WebSurface = {
  key: CALENDAR_MODULE_KEY,
  navLabelKey: `${CALENDAR_MODULE_KEY}:name`,
  summaryKey: `${CALENDAR_MODULE_KEY}:summary`,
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
    const birthdaysRoute = createRoute({
      getParentRoute: () => parent,
      path: "birthdays",
      component: BirthdaysPage,
    });
    const settingsRoute = createRoute({
      getParentRoute: () => parent,
      path: "settings",
      component: CalendarSettingsPage,
    });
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
    return [calendarRoute, newEventRoute, birthdaysRoute, settingsRoute, eventRoute];
  },
  todayCard: CalendarTodayCard,
  settingsScreen: CalendarSettingsPage,
  newEvent: {
    labelKey: `${CALENDAR_MODULE_KEY}:form.makeEvent`,
    icon: "calendar",
    needs: "edit",
    target: newEventTarget,
  },
  notificationSettings: ReminderSettingsSection,
  liveQueries: {
    ...Object.fromEntries(
      calendarEvents
        .filter((definition) => definition.type !== outsideCalendarChangedEvent.type)
        .map((definition) => [definition.type, eventQueries(definition)]),
    ),
    [outsideCalendarChangedEvent.type]: outsideCalendarQueries,
    ...Object.fromEntries(
      commentEvents.map((definition) => [definition.type, commentQueries(definition)]),
    ),
  },
};
