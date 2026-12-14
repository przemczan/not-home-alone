import { Alert, Card, EmptyState } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useUpcomingBirthdays } from "../../api/calendar.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { AddBirthdayLink, BirthdayList, birthdayRangeFrom } from "./birthday-parts.tsx";
import { birthdaysPath } from "./paths.ts";

/** How many of the nearest birthdays the panel lists. */
const NEAREST_COUNT = 5;

/**
 * The 5 nearest birthdays of the 12 months from today, with "Show all" for the rest and, for a
 * member who may make events, "Add birthday".
 */
export function UpcomingBirthdays({
  today,
  mayAdd,
}: {
  /** `YYYY-MM-DD` in the zone the screen shows times in. */
  readonly today: string;
  readonly mayAdd: boolean;
}) {
  const { t } = useTranslation("calendar");
  const birthdays = useUpcomingBirthdays(birthdayRangeFrom(today));
  const nearest = birthdays.data?.birthdays.slice(0, NEAREST_COUNT) ?? [];
  const title = t("birthdays.upcoming");

  return (
    <Card
      title={title}
      padding="none"
      footer={
        <div className="flex flex-wrap gap-3">
          <RouterButtonLink variant="secondary" to={birthdaysPath}>
            {t("birthdays.showAll")}
          </RouterButtonLink>
          {mayAdd ? <AddBirthdayLink /> : null}
        </div>
      }
    >
      {birthdays.isError ? (
        <div className="p-4">
          <Alert tone="danger">{t("birthdays.loadFailed")}</Alert>
        </div>
      ) : null}
      {birthdays.isSuccess && nearest.length === 0 ? (
        <EmptyState icon="calendar" title={t("birthdays.none")} compact />
      ) : null}
      {nearest.length > 0 ? <BirthdayList birthdays={nearest} today={today} label={title} /> : null}
    </Card>
  );
}
