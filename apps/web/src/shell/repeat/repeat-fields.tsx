import {
  REPEAT_INTERVAL_MAX,
  REPEAT_TIMES_MAX,
  repeatUnits,
  type RepeatEnd,
} from "@nothomealone/contracts";
import { Field, FieldRow, Input, Select, Tag } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { toggleWeekday, withUnit, type RepeatDraft } from "./repeat-draft.ts";
import { isoWeekdayOf, weekdayNames } from "./repeat-summary.ts";

const endKinds = ["never", "on", "after"] as const satisfies readonly RepeatEnd["kind"][];

export interface RepeatFieldsProps {
  readonly repeat: RepeatDraft;
  /**
   * The first date, `YYYY-MM-DD`, or "" for none: a task repeats from its due date, an event from
   * its start. Without one, the fields wait for it.
   */
  readonly firstDate: string;
  /** What Repeat says while there is no first date yet, such as "Choose a due date first." */
  readonly needsDateHint?: string;
  /**
   * Whether the repeat stays on its first date, as an event's does: a weekly repeat keeps the
   * date's weekday chosen, and a monthly one's day is the date's, shown but not typed.
   */
  readonly onFirstDate?: boolean;
  readonly onChange: (repeat: RepeatDraft) => void;
}

/** How a task or an event repeats and how its series ends; both wait for a first date. */
export function RepeatFields({
  repeat,
  firstDate,
  needsDateHint,
  onFirstDate = false,
  onChange,
}: RepeatFieldsProps) {
  const { t } = useTranslation("common");
  const needsDate = firstDate === "" && needsDateHint !== undefined ? { hint: needsDateHint } : {};
  const repeats = repeat.unit !== "";
  const keptWeekday = onFirstDate && firstDate !== "" ? isoWeekdayOf(firstDate) : undefined;

  return (
    // Each field is as wide as what it holds (spec.md › Forms), the interval beside the repeat and
    // the end's date or count beside Ends, on one row at 360px too.
    <div className="flex min-w-0 flex-col gap-4">
      <FieldRow>
        <Field label={t("repeat.label")} width="md" {...needsDate}>
          <Select
            disabled={firstDate === ""}
            value={repeat.unit}
            options={[
              { value: "", label: t("repeat.doesntRepeat") },
              ...repeatUnits.map((unit) => ({ value: unit, label: t(`repeat.units.${unit}`) })),
            ]}
            onChange={(value) => {
              const unit = repeatUnits.find((candidate) => candidate === value) ?? "";
              onChange(withUnit(repeat, unit, firstDate));
            }}
          />
        </Field>
        {repeat.unit === "" ? null : (
          <Field label={t("repeat.interval")}>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                className="w-field-xs max-w-full"
                inputMode="numeric"
                min={1}
                max={REPEAT_INTERVAL_MAX}
                required
                value={repeat.interval}
                onChange={(event) => {
                  onChange({ ...repeat, interval: event.target.value });
                }}
              />
              <span className="type-body text-muted-foreground">
                {t(`repeat.intervalUnits.${repeat.unit}`, { count: Number(repeat.interval) || 1 })}
              </span>
            </div>
          </Field>
        )}
      </FieldRow>
      {repeat.unit === "week" ? (
        <WeekdayChips repeat={repeat} kept={keptWeekday} onChange={onChange} />
      ) : null}
      {repeat.unit === "month" ? (
        <Field
          label={t("repeat.dayOfMonth")}
          hint={t(onFirstDate ? "repeat.dayOfMonthOnStart" : "repeat.dayOfMonthHint")}
        >
          <Input
            type="number"
            // The box alone is a number's width, so the hint keeps the form's.
            className="w-field-xs max-w-full"
            inputMode="numeric"
            min={1}
            max={31}
            required
            readOnly={onFirstDate}
            value={repeat.dayOfMonth}
            onChange={(event) => {
              onChange({ ...repeat, dayOfMonth: event.target.value });
            }}
          />
        </Field>
      ) : null}
      <FieldRow>
        <Field label={t("repeat.ends")} width="md" {...needsDate}>
          <Select
            disabled={!repeats}
            value={repeat.ends}
            options={endKinds.map((kind) => ({ value: kind, label: t(`repeat.endKinds.${kind}`) }))}
            onChange={(value) => {
              const ends = endKinds.find((candidate) => candidate === value);
              if (ends !== undefined) onChange({ ...repeat, ends });
            }}
          />
        </Field>
        {repeats && repeat.ends === "on" ? (
          <Field label={t("repeat.endDate")} width="md">
            <Input
              type="date"
              min={firstDate}
              required
              value={repeat.endDate}
              onChange={(event) => {
                onChange({ ...repeat, endDate: event.target.value });
              }}
            />
          </Field>
        ) : null}
        {repeats && repeat.ends === "after" ? (
          <Field label={t("repeat.endTimes")} width="xs">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={REPEAT_TIMES_MAX}
              required
              value={repeat.times}
              onChange={(event) => {
                onChange({ ...repeat, times: event.target.value });
              }}
            />
          </Field>
        ) : null}
      </FieldRow>
    </div>
  );
}

/** The weekdays a weekly repeat falls on, as toggle chips, Monday first. */
function WeekdayChips({
  repeat,
  kept,
  onChange,
}: {
  readonly repeat: RepeatDraft;
  /** A weekday that stays chosen, as an event's start's. */
  readonly kept: number | undefined;
  readonly onChange: (repeat: RepeatDraft) => void;
}) {
  const { t, i18n } = useTranslation("common");
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5">
      <span id={labelId} className="type-label text-foreground">
        {t("repeat.weekdays")}
      </span>
      <div className="flex flex-wrap gap-2">
        {weekdayNames(i18n.language).map((name, index) => {
          const weekday = index + 1;
          return (
            <Tag
              key={name}
              selected={repeat.weekdays.includes(weekday)}
              onClick={() => {
                onChange(toggleWeekday(repeat, weekday, kept));
              }}
            >
              {name}
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
