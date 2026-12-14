import {
  Alert,
  breakpointQueries,
  CalendarView,
  Icon,
  PageHeader,
  type CalendarViewLabels,
  type CalendarViewRange,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOccurrences } from "../../api/calendar.ts";
import { useMembers } from "../../api/members.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useMediaQuery } from "../../shell/use-media-query.ts";
import { CalendarFilters, CalendarToolbar } from "./calendar-toolbar.tsx";
import {
  calendarViewHref,
  defaultCalendarView,
  pickedMembersOf,
  type CalendarSearch,
  type CalendarSearchChange,
} from "./calendar-search.ts";
import { DayList } from "./day-list.tsx";
import { mayEdit } from "./event-rules.ts";
import { memberColoursOf, ofMembers } from "./member-colours.ts";
import { viewEventsOf } from "./occurrence-view.ts";
import { calendarSettingsPath, newEventHref, newEventPath } from "./paths.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { instantAt, wallClockIn } from "./time.ts";
import { UpcomingBirthdays } from "./upcoming-birthdays.tsx";
import { useNow } from "./use-now.ts";
import { useEventViewer } from "./use-event-viewer.ts";

function useViewLabels(): CalendarViewLabels {
  const { t } = useTranslation("calendar");
  return useMemo(
    () => ({
      allDay: t("allDay"),
      more: (count: number) => t("more", { count }),
      noEvents: t("noEvents"),
      private: t("event.private"),
      close: t("event.close"),
      timed: t("grid.timed"),
      week: t("grid.week"),
      events: t("grid.events"),
    }),
    [t],
  );
}

/** "Turns 8", which the views add to a birthday whose age is known. */
function useTurnsLabel(): (count: number) => string {
  const { t } = useTranslation("calendar");
  return useCallback((count: number) => t("birthdays.turns", { count }), [t]);
}

/**
 * The calendar's day, week, month and list views of the events the member sees and the family's
 * profile birthdays, in the zone the screen shows times in, each in its members' colour, beside
 * the upcoming birthdays: a side panel on a wide screen, above the views on a phone. The view, the
 * day, the members picked and "Only events I take part in" are kept in the address; moving between
 * them replaces the history entry, so Back from an event returns to the view it was opened from.
 */
export function CalendarPage({ search }: { readonly search: CalendarSearch }) {
  const { t, i18n } = useTranslation("calendar");
  const navigate = useNavigate();
  const viewer = useEventViewer();
  const zone = useShownTimeZone();
  const members = useMembers();
  const labels = useViewLabels();
  const turnsLabel = useTurnsLabel();
  const wide = useMediaQuery(breakpointQueries.md);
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
  const colours = useMemo(() => memberColoursOf(members.data?.members ?? []), [members.data]);
  const shown = useMemo(
    () => ofMembers(occurrences.data?.occurrences ?? [], picked),
    [occurrences.data, picked],
  );
  const events = useMemo(
    () => viewEventsOf(shown, zone.shown, colours, turnsLabel),
    [shown, zone.shown, colours, turnsLabel],
  );

  function show(changes: CalendarSearchChange) {
    void navigate({ href: calendarViewHref({ ...search, ...changes }), replace: true });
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

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader
        title={t("name")}
        actions={
          <>
            <RouterButtonLink to={calendarSettingsPath} variant="secondary">
              {t("feed.open")}
            </RouterButtonLink>
            {mayMake ? (
              <RouterButtonLink to={newEventPath} iconLeft={<Icon name="plus" size={14} />}>
                {t("toolbar.newEvent")}
              </RouterButtonLink>
            ) : null}
          </>
        }
      />
      <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
        <div className="xl:order-last xl:w-72 xl:flex-none">
          <UpcomingBirthdays today={today} mayAdd={mayMake} />
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:flex-1">
          <CalendarToolbar
            view={view}
            date={date}
            today={today}
            onShow={(changes) => {
              show(changes);
            }}
          />
          <CalendarFilters
            members={members.data?.members ?? []}
            picked={picked}
            takingPart={takingPart}
            onShow={(changes) => {
              show(changes);
            }}
          />
          {occurrences.isError ? <Alert tone="danger">{t("loadFailed")}</Alert> : null}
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
            onEventOpen={(address) => {
              void navigate({ href: address });
            }}
            onDayPick={(day) => {
              show({ date: day });
            }}
            {...(mayMake ? { onSlotPick: makeEventAt } : {})}
          />
          {compact ? <DayList day={date} events={events} /> : null}
        </div>
      </div>
    </div>
  );
}
