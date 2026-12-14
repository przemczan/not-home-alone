import {
  REPEAT_INTERVAL_MAX,
  REPEAT_TIMES_MAX,
  repeatUnits,
  type RepeatEnd,
} from "@nothomealone/contracts";
import { Input, Select, Tag } from "@nothomealone/design-system";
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
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
      <Select
        label={t("repeat.label")}
        disabled={firstDate === ""}
        {...needsDate}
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
      {repeat.unit === "" ? null : (
        <Input
          type="number"
          label={t("repeat.interval")}
          inputMode="numeric"
          min={1}
          max={REPEAT_INTERVAL_MAX}
          required
          value={repeat.interval}
          suffix={t(`repeat.intervalUnits.${repeat.unit}`, { count: Number(repeat.interval) || 1 })}
          onChange={(event) => {
            onChange({ ...repeat, interval: event.target.value });
          }}
        />
      )}
      {repeat.unit === "week" ? (
        <WeekdayChips repeat={repeat} kept={keptWeekday} onChange={onChange} />
      ) : null}
      {repeat.unit === "month" ? (
        // Its own row, so Ends starts the next one.
        <div className="sm:col-start-1">
          <Input
            type="number"
            label={t("repeat.dayOfMonth")}
            hint={t(onFirstDate ? "repeat.dayOfMonthOnStart" : "repeat.dayOfMonthHint")}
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
        </div>
      ) : null}
      <div className="sm:col-start-1">
        <Select
          label={t("repeat.ends")}
          disabled={!repeats}
          {...needsDate}
          value={repeat.ends}
          options={endKinds.map((kind) => ({ value: kind, label: t(`repeat.endKinds.${kind}`) }))}
          onChange={(value) => {
            const ends = endKinds.find((candidate) => candidate === value);
            if (ends !== undefined) onChange({ ...repeat, ends });
          }}
        />
      </div>
      {repeats && repeat.ends === "on" ? (
        <Input
          type="date"
          label={t("repeat.endDate")}
          min={firstDate}
          required
          value={repeat.endDate}
          onChange={(event) => {
            onChange({ ...repeat, endDate: event.target.value });
          }}
        />
      ) : null}
      {repeats && repeat.ends === "after" ? (
        <Input
          type="number"
          label={t("repeat.endTimes")}
          inputMode="numeric"
          min={1}
          max={REPEAT_TIMES_MAX}
          required
          value={repeat.times}
          onChange={(event) => {
            onChange({ ...repeat, times: event.target.value });
          }}
        />
      ) : null}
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
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5 sm:col-span-2">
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
