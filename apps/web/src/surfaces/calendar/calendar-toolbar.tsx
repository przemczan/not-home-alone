import { shownMemberColour, type Member } from "@nothomealone/contracts";
import {
  Button,
  calendarViewKinds,
  Card,
  cn,
  Icon,
  IconButton,
  memberColourTones,
  SegmentedControl,
  Switch,
  Tag,
  type CalendarViewKind,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CalendarSearchChange } from "./calendar-search.ts";
import { TimeZoneNote } from "./shown-time-zone.tsx";
import { stepDate, viewTitle } from "./view-dates.ts";

function isViewKind(value: string): value is CalendarViewKind {
  return calendarViewKinds.some((kind) => kind === value);
}

/** What the toolbar shows and changes: the view, the day, and the filters. */
interface ToolbarProps {
  readonly view: CalendarViewKind;
  readonly date: string;
  readonly today: string;
  readonly members: readonly Member[];
  readonly picked: readonly string[];
  readonly takingPart: boolean;
  /** True on a phone, where the filters fold behind "Filters" so the calendar starts higher. */
  readonly folded: boolean;
  readonly onShow: (changes: CalendarSearchChange) => void;
}

/**
 * The calendar's one toolbar card: the range shown with Back, Today and Forward, and the view; then
 * the filters below a hairline. On a phone the range takes the first line and the views the whole
 * second, and the filters fold behind a "Filters" row saying whose events are shown.
 */
export function CalendarToolbar({
  view,
  date,
  today,
  members,
  picked,
  takingPart,
  folded,
  onShow,
}: ToolbarProps) {
  const { t, i18n } = useTranslation("calendar");
  const pickable = members.filter((member) => member.state !== "removed");
  const filters = (
    <CalendarFilters pickable={pickable} picked={picked} takingPart={takingPart} onShow={onShow} />
  );
  return (
    <Card padding="none" bodyClassName="rounded-inherit">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        {/* First on a phone, beside the buttons; after them from 768px. */}
        <h2
          className="order-1 m-0 min-w-0 flex-1 type-section-title text-foreground md:order-2 md:mx-2 md:flex-none"
          aria-live="polite"
        >
          {viewTitle(view, date, i18n.language)}
        </h2>
        <div className="order-2 flex flex-none items-center gap-1 md:order-1">
          <IconButton
            icon={<Icon name="chevron-left" />}
            label={t("toolbar.previous")}
            onClick={() => {
              onShow({ date: stepDate(view, date, -1) });
            }}
          />
          <Button
            variant="secondary"
            onClick={() => {
              onShow({ date: today });
            }}
          >
            {t("toolbar.today")}
          </Button>
          <IconButton
            icon={<Icon name="chevron-right" />}
            label={t("toolbar.next")}
            onClick={() => {
              onShow({ date: stepDate(view, date, 1) });
            }}
          />
        </div>
        <SegmentedControl
          aria-label={t("toolbar.view")}
          // A phone's whole width, the segments sharing it; at the end of the line from 768px.
          className="order-3 flex w-full *:flex-1 *:justify-center md:ml-auto md:inline-flex md:w-auto md:*:flex-none"
          options={calendarViewKinds.map((kind) => ({ value: kind, label: t(`views.${kind}`) }))}
          value={view}
          onChange={(value) => {
            if (isViewKind(value)) onShow({ view: value });
          }}
        />
      </div>
      {folded ? (
        <FoldedFilters summary={filterSummary(pickable, picked, takingPart, t)}>
          {filters}
        </FoldedFilters>
      ) : (
        <div className="border-t border-solid border-border px-4 py-3">{filters}</div>
      )}
    </Card>
  );
}

/** "Everyone", or the members picked, and "Only events I take part in" when it is on. */
function filterSummary(
  pickable: readonly Member[],
  picked: readonly string[],
  takingPart: boolean,
  t: TFunction<"calendar">,
): string {
  const names = pickable
    .filter((member) => picked.includes(member.id))
    .map((member) => member.displayName);
  const parts = [names.length === 0 ? t("filter.everyone") : names.join(", ")];
  if (takingPart) parts.push(t("filter.mine"));
  return parts.join(" · ");
}

/** The phone's "Filters" row, opening the filters under it; its summary says who is shown. */
function FoldedFilters({
  summary,
  children,
}: {
  readonly summary: string;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation("calendar");
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => {
          setOpen(!open);
        }}
        className={cn(
          "flex min-h-row-relaxed w-full cursor-pointer items-center gap-3 border-0 border-t border-solid border-border bg-transparent px-4 text-left type-label text-foreground hover:bg-accent focus-ring-inset",
          // Closed, it is the card's last row, so its hover fill follows the card's corners.
          !open && "rounded-b-inherit",
        )}
      >
        <Icon name="sliders-horizontal" size={16} className="flex-none text-muted-foreground" />
        {t("filter.title")}{" "}
        <span className="min-w-0 flex-1 truncate text-right font-normal text-muted-foreground">
          {summary}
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
      <div id={contentId} hidden={!open} className="px-4 pt-1 pb-4">
        {children}
      </div>
    </>
  );
}

/**
 * "Whose events", a chip per member, several at once; "Only events I take part in"; and "Show
 * family time" while the device's zone differs from the family's.
 */
function CalendarFilters({
  pickable,
  picked,
  takingPart,
  onShow,
}: {
  /** The members whose events may be picked: those not removed. */
  readonly pickable: readonly Member[];
  readonly picked: readonly string[];
  readonly takingPart: boolean;
  readonly onShow: (changes: CalendarSearchChange) => void;
}) {
  const { t } = useTranslation("calendar");
  const whoseId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      {pickable.length > 1 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span id={whoseId} className="mr-1 type-label text-muted-foreground">
            {t("filter.members")}
          </span>
          <div role="group" aria-labelledby={whoseId} className="flex flex-wrap gap-2">
            {pickable.map((member) => {
              const selected = picked.includes(member.id);
              return (
                <Tag
                  key={member.id}
                  selected={selected}
                  icon={
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-full bg-(--nha-member-strong)"
                      style={{
                        "--nha-member-strong": memberColourTones(shownMemberColour(member)).strong,
                      }}
                    />
                  }
                  onClick={() => {
                    onShow({
                      members: (selected
                        ? picked.filter((id) => id !== member.id)
                        : [...picked, member.id]
                      ).join(","),
                    });
                  }}
                >
                  {member.displayName}
                </Tag>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 md:ml-auto">
        <Switch
          label={t("filter.mine")}
          checked={takingPart}
          onChange={(checked) => {
            onShow(checked ? { mine: 1 } : { mine: undefined });
          }}
        />
        <TimeZoneNote />
      </div>
    </div>
  );
}
