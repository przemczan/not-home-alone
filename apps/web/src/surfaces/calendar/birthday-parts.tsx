import type { UpcomingBirthday } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { BirthdayRange } from "../../api/calendar.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { BIRTHDAY_MARK } from "./occurrence-view.ts";
import { eventPath, memberPath, newBirthdayHref } from "./paths.ts";
import { addDays, utcDay } from "./time.ts";

/** The days of the 12 months from `today` on, both included, which the birthdays are listed for. */
export function birthdayRangeFrom(today: string): BirthdayRange {
  return { from: today, to: addDays(today, 364) };
}

/**
 * Where a birthday opens: a profile birthday its member's page, where it is changed; one made in
 * the calendar its event at that occurrence.
 */
export function birthdayAddress(birthday: UpcomingBirthday): string {
  return birthday.source === "profile"
    ? memberPath(birthday.memberId)
    : eventPath(birthday.eventId, birthday.occurrence);
}

function nameOf(birthday: UpcomingBirthday): string {
  return birthday.source === "profile" ? birthday.displayName : birthday.title;
}

/** A birthday's day without its year, as it comes back every year: "Mon, Dec 14". */
function formatBirthdayDate(day: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(utcDay(day));
}

/** Its day, "Today" or "Tomorrow" when it is that near, and the age turned when it is known. */
function whenText(
  birthday: UpcomingBirthday,
  today: string,
  t: TFunction<"calendar">,
  language: string,
): string {
  const parts = [formatBirthdayDate(birthday.date, language)];
  if (birthday.date === today) parts.push(t("birthdays.today"));
  if (birthday.date === addDays(today, 1)) parts.push(t("birthdays.tomorrow"));
  if (birthday.turns !== null) parts.push(t("birthdays.turns", { count: birthday.turns }));
  return parts.join(" · ");
}

/**
 * A birthday in a line naming the next ones: "Grandma, tomorrow" when it is that near, else
 * "Anna, Wed, Jan 20". "Today" and "Tomorrow" are lower-cased, as they come after the name.
 */
export function nextBirthdayText(
  birthday: UpcomingBirthday,
  today: string,
  t: TFunction<"calendar">,
  language: string,
): string {
  const near =
    birthday.date === today
      ? t("birthdays.today")
      : birthday.date === addDays(today, 1)
        ? t("birthdays.tomorrow")
        : undefined;
  const when = near?.toLocaleLowerCase(language) ?? formatBirthdayDate(birthday.date, language);
  return t("birthdays.next", { name: nameOf(birthday), when });
}

/** Birthdays as a list, each with its cake, name and day, opening its member or its event. */
export function BirthdayList({
  birthdays,
  today,
  label,
}: {
  readonly birthdays: readonly UpcomingBirthday[];
  /** `YYYY-MM-DD`, which "Today" and "Tomorrow" are told from. */
  readonly today: string;
  readonly label: string;
}) {
  const { t, i18n } = useTranslation("calendar");
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col p-0">
      {birthdays.map((birthday) => {
        const address = birthdayAddress(birthday);
        return (
          <li
            key={`${address}#${birthday.date}`}
            className="border-t border-solid border-border first:border-t-0"
          >
            <Link
              // The href, which keeps an occurrence's `?at=`, wins over `to`.
              to={address}
              href={address}
              className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
            >
              <span aria-hidden="true" className="flex-none type-body">
                {BIRTHDAY_MARK}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="type-body font-semibold wrap-anywhere">{nameOf(birthday)}</span>{" "}
                <span className="type-body-sm text-subtle-foreground">
                  {whenText(birthday, today, t, i18n.language)}
                </span>
              </span>
              <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** "Add birthday": a new event of the Birthday category, for a member who may make events. */
export function AddBirthdayLink() {
  const { t } = useTranslation("calendar");
  return (
    <RouterButtonLink
      variant="secondary"
      // The href, which keeps the `?category=`, wins over `to`.
      to={newBirthdayHref}
      href={newBirthdayHref}
      iconLeft={<Icon name="plus" size={14} />}
    >
      {t("birthdays.add")}
    </RouterButtonLink>
  );
}
