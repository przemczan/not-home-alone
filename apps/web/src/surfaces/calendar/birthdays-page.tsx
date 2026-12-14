import type { UpcomingBirthday } from "@nothomealone/contracts";
import { Alert, Card, EmptyState, PageHeader } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useUpcomingBirthdays } from "../../api/calendar.ts";
import { AddBirthdayLink, BirthdayList, birthdayRangeFrom } from "./birthday-parts.tsx";
import { BackLink } from "./event-parts.tsx";
import { mayEdit } from "./event-rules.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { useEventViewer } from "./use-event-viewer.ts";
import { useNow } from "./use-now.ts";
import { viewTitle } from "./view-dates.ts";

interface BirthdayMonth {
  /** `YYYY-MM`. */
  readonly month: string;
  readonly birthdays: readonly UpcomingBirthday[];
}

/** The birthdays by month, in the order given, which is by date. */
function byMonth(birthdays: readonly UpcomingBirthday[]): readonly BirthdayMonth[] {
  const months = new Map<string, UpcomingBirthday[]>();
  for (const birthday of birthdays) {
    const month = birthday.date.slice(0, "YYYY-MM".length);
    months.set(month, [...(months.get(month) ?? []), birthday]);
  }
  return [...months].map(([month, ofMonth]) => ({ month, birthdays: ofMonth }));
}

/** Every birthday of the 12 months from today, under the month it falls in. */
export function BirthdaysPage() {
  const { t, i18n } = useTranslation("calendar");
  const viewer = useEventViewer();
  const zone = useShownTimeZone();
  const today = useNow(zone.shown).slice(0, "YYYY-MM-DD".length);
  const birthdays = useUpcomingBirthdays(birthdayRangeFrom(today));
  const months = byMonth(birthdays.data?.birthdays ?? []);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={<BackLink />}
        title={t("birthdays.upcoming")}
        actions={viewer !== undefined && mayEdit(viewer) ? <AddBirthdayLink /> : null}
      />
      {birthdays.isError ? <Alert tone="danger">{t("birthdays.loadFailed")}</Alert> : null}
      {birthdays.isSuccess && months.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="calendar" title={t("birthdays.none")} compact />
        </Card>
      ) : null}
      {months.map(({ month, birthdays: ofMonth }) => {
        const heading = viewTitle("month", `${month}-01`, i18n.language);
        return (
          <section key={month} className="flex flex-col gap-2">
            <h2 className="m-0 type-section-title text-foreground">{heading}</h2>
            <Card padding="none">
              <BirthdayList birthdays={ofMonth} today={today} label={heading} />
            </Card>
          </section>
        );
      })}
    </div>
  );
}
