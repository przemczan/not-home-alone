import { Button, Icon, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { OutsideScreenEvent } from "./occurrence-view.ts";
import { OutsideCalendarCard } from "./outside-calendar-parts.tsx";
import { SheetOrDialog } from "./sheet-or-dialog.tsx";
import { addDays, formatDayHeading, formatWallTimes } from "./time.ts";

/** The dialog's width in px, as a form's. */
const DETAILS_WIDTH = 560;

/**
 * An outside calendar's event opened over the page it was picked on, read-only: it changes only in
 * its own calendar. It shows the event it was opened with, as an update gives events new ids.
 */
export function OutsideEventDetails({
  event,
  onClose,
}: {
  readonly event: OutsideScreenEvent;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const { place, description } = event.item;
  return (
    <SheetOrDialog
      title={<span className="wrap-anywhere">{event.title}</span>}
      width={DETAILS_WIDTH}
      onClose={onClose}
      actions={{
        primary: (
          <Button variant="secondary" onClick={onClose}>
            {t("event.close")}
          </Button>
        ),
      }}
    >
      <div className="flex min-w-0 flex-col gap-5">
        <OutsideCalendarCard name={event.outsideCalendar} colour={event.colour}>
          {t("outside.event.source")}
        </OutsideCalendarCard>
        <dl className="m-0 flex min-w-0 flex-col gap-4">
          <Fact icon="clock" label={t("event.when")}>
            <When event={event} />
          </Fact>
          {place.trim() === "" ? null : (
            <Fact icon="map-pin" label={t("event.place")}>
              {place}
            </Fact>
          )}
          {description.trim() === "" ? null : (
            <Fact icon="file-text" label={t("form.description")}>
              {description}
            </Fact>
          )}
        </dl>
      </div>
    </SheetOrDialog>
  );
}

/** Its day over its times or "All day"; over more than one day, its start over its end. */
function When({ event }: { readonly event: OutsideScreenEvent }) {
  const { t, i18n } = useTranslation("calendar");
  const { allDay, start, end } = event;
  const firstDay = formatDayHeading(start.slice(0, 10), i18n.language);
  // An all-day event's end is the day after its last.
  const lastDay = formatDayHeading(allDay ? addDays(end, -1) : end.slice(0, 10), i18n.language);
  const severalDays = firstDay !== lastDay;
  const lines = allDay
    ? [severalDays ? `${firstDay} – ${lastDay}` : firstDay, t("allDay")]
    : severalDays
      ? [
          `${firstDay}, ${formatWallTimes(start, start, i18n.language)} –`,
          `${lastDay}, ${formatWallTimes(end, end, i18n.language)}`,
        ]
      : [firstDay, formatWallTimes(start, end, i18n.language)];
  return lines.map((line) => (
    <span key={line} className="block">
      {line}
    </span>
  ));
}

function Fact({
  icon,
  label,
  children,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="relative min-w-0 pl-8">
      <Icon name={icon} size={16} className="absolute top-0.5 left-0 text-muted-foreground" />
      <dt className="type-label text-muted-foreground">{label}</dt>
      <dd className="m-0 type-body wrap-anywhere whitespace-pre-line text-foreground">
        {children}
      </dd>
    </div>
  );
}
