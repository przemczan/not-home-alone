import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOccurrences, useUpcomingBirthdays } from "../../api/calendar.ts";
import { TodayCardFrame, todayCardState } from "../../shell/today-card.tsx";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import { BirthdayList } from "./birthday-parts.tsx";
import { DayEventRows, fallsOn } from "./day-list.tsx";
import type { OutsideScreenEvent } from "./occurrence-view.ts";
import { OutsideEventDetails } from "./outside-event-details.tsx";
import { birthdaysPath } from "./paths.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { zoneName } from "./time.ts";
import { birthdayWeekFrom, nearestBirthdays } from "./today-birthdays.ts";
import { useNow } from "./use-now.ts";
import { useScreenEvents } from "./use-screen-events.ts";

/**
 * The calendar's card on Today (docs/modules/spec.md#today-cards): today's events, outside
 * calendars' ones among them, as the phone month's day list shows them, then the next 3 birthdays
 * of the coming week with "Show all". Today is the day in the zone the calendar shows times in,
 * moving on at midnight, and the card says which zone that is while it isn't the family's, as the
 * calendar does.
 */
export function CalendarTodayCard({ module }: TodayCardProps) {
  const { t } = useTranslation("calendar");
  const zone = useShownTimeZone();
  const today = useNow(zone.shown).slice(0, "YYYY-MM-DD".length);
  const occurrences = useOccurrences({
    from: today,
    to: today,
    timeZone: zone.shown,
    takingPart: false,
  });
  const birthdays = useUpcomingBirthdays(birthdayWeekFrom(today));

  // Birthdays have their own list below: profile ones and Birthday events alike, so none shows
  // twice. A list kept from yesterday while today's loads keeps only what falls on today.
  const items = useMemo(
    () =>
      (occurrences.data?.occurrences ?? []).filter(
        (item) =>
          item.kind === "outside" || (item.kind === "event" && item.category !== "birthday"),
      ),
    [occurrences.data],
  );
  const events = useScreenEvents(items, zone.shown).filter((event) => fallsOn(event, today));
  const [opened, setOpened] = useState<OutsideScreenEvent | undefined>(undefined);
  const nearest = nearestBirthdays(birthdays.data?.birthdays ?? []);

  const title = t("today.title");
  const birthdaysTitle = t("today.birthdays");
  const state = todayCardState(
    { isError: occurrences.isError || birthdays.isError },
    occurrences.data !== undefined && birthdays.data !== undefined,
    events.length === 0 && nearest.length === 0,
  );

  return (
    <>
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
        footer={
          nearest.length === 0 ? undefined : { label: t("today.showAll"), href: birthdaysPath }
        }
      >
        {events.length === 0 ? (
          <p className="m-0 px-4 py-3 type-body-sm text-muted-foreground">{t("today.none")}</p>
        ) : (
          <div className="p-2">
            <DayEventRows events={events} label={title} onOutsideOpen={setOpened} />
          </div>
        )}
        {nearest.length === 0 ? null : (
          <section className="border-t border-solid border-border">
            <h3 className="m-0 px-4 pt-3 pb-1 type-label text-muted-foreground">
              {birthdaysTitle}
            </h3>
            <BirthdayList birthdays={nearest} today={today} label={birthdaysTitle} />
          </section>
        )}
      </TodayCardFrame>
      {/* Beside the card, whose state may change to empty under an opened event. */}
      {opened === undefined ? null : (
        <OutsideEventDetails
          event={opened}
          onClose={() => {
            setOpened(undefined);
          }}
        />
      )}
    </>
  );
}
