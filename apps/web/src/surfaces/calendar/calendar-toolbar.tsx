import type { Member } from "@nothomealone/contracts";
import {
  Button,
  calendarViewKinds,
  cn,
  Icon,
  IconButton,
  SegmentedControl,
  Switch,
  Tag,
  type CalendarViewKind,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import type { CalendarSearchChange } from "./calendar-search.ts";
import { TimeZoneNote } from "./shown-time-zone.tsx";
import { stepDate, viewTitle } from "./view-dates.ts";

function isViewKind(value: string): value is CalendarViewKind {
  return calendarViewKinds.some((kind) => kind === value);
}

/** Back, Today and Forward, the range shown, and the view. */
export function CalendarToolbar({
  view,
  date,
  today,
  onShow,
}: {
  readonly view: CalendarViewKind;
  readonly date: string;
  readonly today: string;
  readonly onShow: (changes: CalendarSearchChange) => void;
}) {
  const { t, i18n } = useTranslation("calendar");
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-2">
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
        <h2 className="m-0 min-w-0 type-section-title text-foreground" aria-live="polite">
          {viewTitle(view, date, i18n.language)}
        </h2>
      </div>
      <SegmentedControl
        aria-label={t("toolbar.view")}
        options={calendarViewKinds.map((kind) => ({ value: kind, label: t(`views.${kind}`) }))}
        value={view}
        onChange={(value) => {
          if (isViewKind(value)) onShow({ view: value });
        }}
      />
    </div>
  );
}

/** A chip per member, several at once, "Only events I take part in", and the time zone note. */
export function CalendarFilters({
  members,
  picked,
  takingPart,
  onShow,
}: {
  readonly members: readonly Member[];
  readonly picked: readonly string[];
  readonly takingPart: boolean;
  readonly onShow: (changes: CalendarSearchChange) => void;
}) {
  const { t } = useTranslation("calendar");
  const pickable = members.filter((member) => member.state !== "removed");
  return (
    <div className="flex flex-col gap-3">
      {pickable.length > 1 ? (
        <div role="group" aria-label={t("filter.members")} className="flex flex-wrap gap-2">
          {pickable.map((member) => {
            const selected = picked.includes(member.id);
            return (
              <Tag
                key={member.id}
                selected={selected}
                icon={
                  <span
                    aria-hidden="true"
                    className={cn("size-2.5 rounded-full", memberColourSwatches[member.colour])}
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
      ) : null}
      <Switch
        label={t("filter.mine")}
        checked={takingPart}
        onChange={(checked) => {
          onShow(checked ? { mine: 1 } : { mine: undefined });
        }}
      />
      <TimeZoneNote />
    </div>
  );
}
