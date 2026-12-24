import {
  breakpointQueries,
  CalendarView,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  type CalendarViewLabels,
  type CalendarViewRange,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOccurrences, useOutsideCalendars } from "../../api/calendar.ts";
import { useMembers } from "../../api/members.ts";
import { RouterButtonLink, RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { CalendarToolbar } from "./calendar-toolbar.tsx";
import {
  calendarViewHref,
  defaultCalendarView,
  pickedMembersOf,
  type CalendarSearch,
  type CalendarSearchChange,
} from "./calendar-search.ts";
import { DayList } from "./day-list.tsx";
import { mayEdit } from "./event-rules.ts";
import { ofMembers } from "./member-colours.ts";
import { isOutsideEvent, type OutsideScreenEvent } from "./occurrence-view.ts";
import { OutsideEventDetails } from "./outside-event-details.tsx";
import { calendarSettingsPath, newEventHref, newEventPath } from "./paths.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { instantAt, wallClockIn } from "./time.ts";
import { UpcomingBirthdays } from "./upcoming-birthdays.tsx";
import { useNow } from "./use-now.ts";
import { useEventViewer } from "./use-event-viewer.ts";
import { useScreenEvents } from "./use-screen-events.ts";

function useViewLabels(): CalendarViewLabels {
  const { t } = useTranslation("calendar");
  return useMemo(
    () => ({
      allDay: t("allDay"),
      more: (count: number) => t("more", { count }),
      noEvents: t("noEvents"),
      private: t("event.private"),
      outside: t("outside.event.unnamed"),
      close: t("event.close"),
      timed: t("grid.timed"),
      week: t("grid.week"),
      events: t("grid.events"),
      newEventOn: (date: string) => t("grid.newEventOn", { date }),
    }),
    [t],
  );
}

/** How many skeleton rows stand in for the calendar while its events load. */
const LOADING_ROWS = 6;

/**
 * The calendar's day, week, month and list views of the events the member sees, the family's
 * profile birthdays and the outside calendars' events, which open in place, in the zone the screen
 * shows times in, each in its members' or calendar's colour: a toolbar card, then the calendar's own
 * card, beside the upcoming birthdays, a side card from 1280px and a folded card above the calendar
 * under it. The view, the day, the members picked and "Only events I take part in" are kept in the
 * address; moving between them replaces the history entry, so Back from an event returns to the view
 * it was opened from.
 */
export function CalendarPage({ search }: { readonly search: CalendarSearch }) {
  const { t, i18n } = useTranslation("calendar");
  const navigate = useNavigate();
  const viewer = useEventViewer();
  const zone = useShownTimeZone();
  const members = useMembers();
  const outsideCalendars = useOutsideCalendars();
  const labels = useViewLabels();
  const wide = useMediaQuery(breakpointQueries.md);
  // From `xl` Upcoming birthdays is a side card; under it, another card folded above the calendar.
  const sidePanel = useMediaQuery(breakpointQueries.xl);
  const now = useNow(zone.shown);
  const [range, setRange] = useState<CalendarViewRange | undefined>(undefined);

  const view = search.view ?? defaultCalendarView;
  const today = now.slice(0, 10);
  const date = search.date ?? today;
  const picked = useMemo(() => pickedMembersOf(search), [search]);
  const takingPart = search.mine === 1;
  const compact = !wide && view === "month";
  const mayMake = viewer !== undefined && mayEdit(viewer);

  const occurrences = useOccurrences(
    range === undefined ? undefined : { ...range, timeZone: zone.shown, takingPart },
  );
  const shown = useMemo(
    () => ofMembers(occurrences.data?.occurrences ?? [], picked),
    [occurrences.data, picked],
  );
  const events = useScreenEvents(shown, zone.shown);
  const [opened, setOpened] = useState<OutsideScreenEvent | undefined>(undefined);

  function show(changes: CalendarSearchChange) {
    void navigate({ href: calendarViewHref({ ...search, ...changes }), replace: true });
  }

  function openEvent(id: string) {
    const event = events.find((candidate) => candidate.id === id);
    if (event === undefined) return;
    if (isOutsideEvent(event)) setOpened(event);
    else void navigate({ href: event.id });
  }

  /** A day or time picked on the views, moved to the family's clock, which the form starts on. */
  function makeEventAt(start: string, allDay: boolean) {
    if (allDay || zone.family === undefined) {
      void navigate({ href: newEventHref({ date: start.slice(0, 10) }) });
      return;
    }
    const [day = "", time = ""] = start.split("T");
    const familyClock = wallClockIn(instantAt({ date: day, time }, zone.shown), zone.family);
    void navigate({ href: newEventHref({ start: `${familyClock.date}T${familyClock.time}` }) });
  }

  /** What the calendar's card shows in place of the views, if anything. */
  function viewsState() {
    if (occurrences.isError) {
      return (
        <div className="p-4">
          <ErrorState
            title={t("loadFailed")}
            description={t("loadFailedHint")}
            retryLabel={t("states.tryAgain")}
            retrying={occurrences.isFetching}
            onRetry={() => {
              void occurrences.refetch();
            }}
          />
        </div>
      );
    }
    // Only the first load: a later range keeps the events shown until its own arrive.
    if (occurrences.isPending) {
      return (
        <LoadingState
          label={t("states.loading")}
          slowMessage={t("states.slow")}
          rows={LOADING_ROWS}
        />
      );
    }
    // An empty month or week is still a grid whose days start an event; an empty list is not.
    if (view === "list" && events.length === 0) {
      return <EmptyState icon="calendar" title={t("noEvents")} description={t("empty.body")} />;
    }
    return null;
  }
  const state = viewsState();

  const birthdays = <UpcomingBirthdays today={today} mayAdd={mayMake} folded={!sidePanel} />;

  return (
    <PageLayout>
      <PageHeader
        title={t("name")}
        actions={
          <>
            {/* Its icon alone on a phone, so the title row keeps room for New event. */}
            {wide ? (
              <RouterButtonLink
                to={calendarSettingsPath}
                variant="secondary"
                iconLeft={<Icon name="settings" size={14} />}
              >
                {t("feed.pageTitle")}
              </RouterButtonLink>
            ) : (
              <RouterIconButtonLink
                to={calendarSettingsPath}
                variant="secondary"
                icon={<Icon name="settings" />}
                label={t("feed.pageTitle")}
              />
            )}
            {mayMake ? (
              <RouterButtonLink to={newEventPath} iconLeft={<Icon name="plus" size={14} />}>
                {t("toolbar.newEvent")}
              </RouterButtonLink>
            ) : null}
          </>
        }
      />
      <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 xl:flex-1">
          {sidePanel ? null : birthdays}
          <CalendarToolbar
            view={view}
            date={date}
            today={today}
            members={members.data?.members ?? []}
            outsideCalendars={outsideCalendars.data?.calendars ?? []}
            picked={picked}
            takingPart={takingPart}
            folded={!wide}
            onShow={(changes) => {
              show(changes);
            }}
          />
          <Card padding="none" bodyClassName="rounded-inherit">
            {state}
            {/* Kept, only hidden, under a state: the views say which days to load. */}
            <div hidden={state !== null}>
              <CalendarView
                view={view}
                date={date}
                now={now}
                locale={i18n.language}
                labels={labels}
                compact={compact}
                {...(compact ? { pickedDate: date } : {})}
                events={events}
                onRangeChange={setRange}
                onEventOpen={openEvent}
                onDayPick={(day) => {
                  show({ date: day });
                }}
                {...(mayMake ? { onSlotPick: makeEventAt } : {})}
              />
              {compact ? (
                <DayList
                  day={date}
                  events={events}
                  onOutsideOpen={setOpened}
                  newEventHref={mayMake ? newEventHref({ date }) : undefined}
                />
              ) : null}
            </div>
          </Card>
        </div>
        {sidePanel ? <div className="w-72 flex-none">{birthdays}</div> : null}
      </div>
      {opened === undefined ? null : (
        <OutsideEventDetails
          event={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </PageLayout>
  );
}
