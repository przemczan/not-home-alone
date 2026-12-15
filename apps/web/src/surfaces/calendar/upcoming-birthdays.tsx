import { Alert, Card, cn, EmptyState, Icon } from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useUpcomingBirthdays } from "../../api/calendar.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import {
  AddBirthdayLink,
  BirthdayList,
  birthdayRangeFrom,
  nextBirthdayText,
} from "./birthday-parts.tsx";
import { BIRTHDAY_MARK } from "./occurrence-view.ts";
import { birthdaysPath } from "./paths.ts";

/** How many of the nearest birthdays the panel lists. */
const NEAREST_COUNT = 5;

/** How many birthdays the folded card's line names. */
const NAMED_COUNT = 2;

/**
 * The 5 nearest birthdays of the 12 months from today, with "Show all" for the rest and, for a
 * member who may make events, "Add birthday": a side card on a wide screen; folded, a card whose
 * line names the next two, which opens to the same list.
 */
export function UpcomingBirthdays({
  today,
  mayAdd,
  folded,
}: {
  /** `YYYY-MM-DD` in the zone the screen shows times in. */
  readonly today: string;
  readonly mayAdd: boolean;
  /** True under 1280px, where it sits above the calendar folded, so the calendar starts higher. */
  readonly folded: boolean;
}) {
  const { t, i18n } = useTranslation("calendar");
  const birthdays = useUpcomingBirthdays(birthdayRangeFrom(today));
  const nearest = birthdays.data?.birthdays.slice(0, NEAREST_COUNT) ?? [];
  const title = t("birthdays.upcoming");

  const list = (
    <>
      {birthdays.isError ? (
        <div className="p-4">
          <Alert tone="danger">{t("birthdays.loadFailed")}</Alert>
        </div>
      ) : null}
      {birthdays.isSuccess && nearest.length === 0 ? (
        <EmptyState icon="calendar" title={t("birthdays.none")} compact />
      ) : null}
      {nearest.length > 0 ? <BirthdayList birthdays={nearest} today={today} label={title} /> : null}
    </>
  );
  const links = (
    <div className="flex flex-wrap gap-3">
      <RouterButtonLink variant="secondary" to={birthdaysPath}>
        {t("birthdays.showAll")}
      </RouterButtonLink>
      {mayAdd ? <AddBirthdayLink /> : null}
    </div>
  );

  if (!folded) {
    return (
      <Card title={title} padding="none" footer={links}>
        {list}
      </Card>
    );
  }
  const named = nearest
    .slice(0, NAMED_COUNT)
    .map((birthday) => nextBirthdayText(birthday, today, t, i18n.language))
    .join(" · ");
  return (
    <FoldedCard
      title={title}
      line={birthdays.isSuccess && nearest.length === 0 ? t("birthdays.none") : named}
    >
      {list}
      <div className="border-t border-solid border-border px-4 py-3">{links}</div>
    </FoldedCard>
  );
}

/** A card that is one row, its title and a line under it, which opens to show the rest below. */
function FoldedCard({
  title,
  line,
  children,
}: {
  readonly title: string;
  readonly line: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <Card padding="none" bodyClassName="rounded-inherit">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => {
          setOpen(!open);
        }}
        className={cn(
          "flex min-h-15 w-full cursor-pointer items-center gap-3 border-0 bg-transparent py-2 pr-3 pl-4 text-left text-foreground hover:bg-accent focus-ring-inset",
          // Open, the list sits flush under it, so its hover fill keeps square bottom corners.
          open ? "rounded-t-inherit" : "rounded-inherit",
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-9 flex-none place-items-center rounded-sm bg-brand-subtle type-body"
        >
          {BIRTHDAY_MARK}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="type-card-title">{title}</span>{" "}
          {line === "" ? null : (
            <span className="truncate type-body-sm text-subtle-foreground">{line}</span>
          )}
        </span>
        <Icon
          name="chevron-down"
          size={16}
          className={cn(
            "flex-none text-muted-foreground transition-transform duration-fast ease-out motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      <div id={contentId} hidden={!open} className="border-t border-solid border-border">
        {children}
      </div>
    </Card>
  );
}
