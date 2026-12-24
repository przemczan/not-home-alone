import type { CalendarOccurrenceItem } from "@nothomealone/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useOutsideCalendars } from "../../api/calendar.ts";
import { useMembers } from "../../api/members.ts";
import { memberColoursOf } from "./member-colours.ts";
import { viewEventsOf, type CalendarScreenEvent } from "./occurrence-view.ts";

/**
 * The items as the calendar and Today draw them, in their members' or outside calendars' colours.
 * Members or outside calendars that haven't loaded, or failed to, cost only the colours and names.
 */
export function useScreenEvents(
  items: readonly CalendarOccurrenceItem[],
  shownZone: string,
): readonly CalendarScreenEvent[] {
  const { t } = useTranslation("calendar");
  const members = useMembers().data?.members;
  const outsideCalendars = useOutsideCalendars().data?.calendars;
  return useMemo(
    () =>
      viewEventsOf(items, {
        shownZone,
        colours: memberColoursOf(members ?? []),
        turnsLabel: (count) => t("birthdays.turns", { count }),
        outsideCalendars: outsideCalendars ?? [],
        unnamedCalendar: t("outside.event.unnamed"),
        noTitle: t("outside.event.noTitle"),
      }),
    [items, shownZone, members, outsideCalendars, t],
  );
}
