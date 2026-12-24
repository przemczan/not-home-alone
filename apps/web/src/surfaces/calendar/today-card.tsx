import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOccurrences, useUpcomingBirthdays } from "../../api/calendar.ts";
import { useMembers } from "../../api/members.ts";
import { TodayCardFrame, todayCardState } from "../../shell/today-card.tsx";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import { BirthdayList } from "./birthday-parts.tsx";
import { DayEventRows, fallsOn } from "./day-list.tsx";
import { memberColoursOf } from "./member-colours.ts";
import { viewEventsOf } from "./occurrence-view.ts";
import { birthdaysPath } from "./paths.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { zoneName } from "./time.ts";
import { birthdayWeekFrom, nearestBirthdays } from "./today-birthdays.ts";
import { useNow } from "./use-now.ts";

/**
 * The calendar's card on Today (docs/modules/spec.md#today-cards): today's events, as the phone
 * month's day list shows them, then the next 3 birthdays of the coming week with "Show all". Today
 * is the day in the zone the calendar shows times in, moving on at midnight, and the card says
 * which zone that is while it isn't the family's, as the calendar does.
 */
export function CalendarTodayCard({ module }: TodayCardProps) {
  const { t } = useTranslation("calendar");
  const zone = useShownTimeZone();
  const today = useNow(zone.shown).slice(0, "YYYY-MM-DD".length);
  const members = useMembers();
  const occurrences = useOccurrences({
    from: today,
    to: today,
    timeZone: zone.shown,
    takingPart: false,
  });
  const birthdays = useUpcomingBirthdays(birthdayWeekFrom(today));
  const turnsLabel = useCallback((count: number) => t("birthdays.turns", { count }), [t]);

  const colours = useMemo(() => memberColoursOf(members.data?.members ?? []), [members.data]);
  // Birthdays have their own list below: profile ones and Birthday events alike, so none shows
  // twice. A list kept from yesterday while today's loads keeps only what falls on today.
  const events = useMemo(
    () =>
      viewEventsOf(
        (occurrences.data?.occurrences ?? [])
          .filter((item) => item.kind === "event")
          .filter((item) => item.category !== "birthday"),
        zone.shown,
        colours,
        turnsLabel,
      ).filter((event) => fallsOn(event, today)),
    [occurrences.data, zone.shown, colours, turnsLabel, today],
  );
  const nearest = nearestBirthdays(birthdays.data?.birthdays ?? []);

  const title = t("today.title");
  const birthdaysTitle = t("today.birthdays");
  const state = todayCardState(
    { isError: occurrences.isError || birthdays.isError },
    occurrences.data !== undefined && birthdays.data !== undefined,
    events.length === 0 && nearest.length === 0,
  );

  return (
    <TodayCardFrame
      module={module}
      title={title}
      state={state}
      error={occurrences.error ?? birthdays.error}
      onRetry={() => {
        void occurrences.refetch();
        void birthdays.refetch();
      }}
      retrying={occurrences.isFetching || birthdays.isFetching}
      emptyTitle={t("today.none")}
      emptyIcon="calendar"
      note={zone.differs ? t("zone.timesIn", { zone: zoneName(zone.shown) }) : undefined}
      footer={nearest.length === 0 ? undefined : { label: t("today.showAll"), href: birthdaysPath }}
    >
      {events.length === 0 ? (
        <p className="m-0 px-4 py-3 type-body-sm text-muted-foreground">{t("today.none")}</p>
      ) : (
        <div className="p-2">
          <DayEventRows events={events} label={title} />
        </div>
      )}
      {nearest.length === 0 ? null : (
        <section className="border-t border-solid border-border">
          <h3 className="m-0 px-4 pt-3 pb-1 type-label text-muted-foreground">{birthdaysTitle}</h3>
          <BirthdayList birthdays={nearest} today={today} label={birthdaysTitle} />
        </section>
      )}
    </TodayCardFrame>
  );
}
