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
import { weekdayNames } from "./repeat-summary.ts";

const endKinds = ["never", "on", "after"] as const satisfies readonly RepeatEnd["kind"][];

export interface RepeatFieldsProps {
  readonly repeat: RepeatDraft;
  /** The task's due date, `YYYY-MM-DD`, or "" for none: a task repeats from its due date. */
  readonly dueDate: string;
  readonly onChange: (repeat: RepeatDraft) => void;
}

/** How the task repeats and how its series ends; both wait for a due date. */
export function RepeatFields({ repeat, dueDate, onChange }: RepeatFieldsProps) {
  const { t } = useTranslation("tasks");
  const needsDate = dueDate === "" ? { hint: t("form.repeatNeedsDate") } : {};
  const repeats = repeat.unit !== "";

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
      <Select
        label={t("form.repeat")}
        disabled={dueDate === ""}
        {...needsDate}
        value={repeat.unit}
        options={[
          { value: "", label: t("form.doesntRepeat") },
          ...repeatUnits.map((unit) => ({ value: unit, label: t(`form.repeatUnits.${unit}`) })),
        ]}
        onChange={(value) => {
          const unit = repeatUnits.find((candidate) => candidate === value) ?? "";
          onChange(withUnit(repeat, unit, dueDate));
        }}
      />
      {repeat.unit === "" ? null : (
        <Input
          type="number"
          label={t("form.interval")}
          inputMode="numeric"
          min={1}
          max={REPEAT_INTERVAL_MAX}
          required
          value={repeat.interval}
          suffix={t(`form.intervalUnits.${repeat.unit}`, { count: Number(repeat.interval) || 1 })}
          onChange={(event) => {
            onChange({ ...repeat, interval: event.target.value });
          }}
        />
      )}
      {repeat.unit === "week" ? <WeekdayChips repeat={repeat} onChange={onChange} /> : null}
      {repeat.unit === "month" ? (
        // Its own row, so Ends starts the next one.
        <div className="sm:col-start-1">
          <Input
            type="number"
            label={t("form.dayOfMonth")}
            hint={t("form.dayOfMonthHint")}
            inputMode="numeric"
            min={1}
            max={31}
            required
            value={repeat.dayOfMonth}
            onChange={(event) => {
              onChange({ ...repeat, dayOfMonth: event.target.value });
            }}
          />
        </div>
      ) : null}
      <div className="sm:col-start-1">
        <Select
          label={t("form.ends")}
          disabled={!repeats}
          {...needsDate}
          value={repeat.ends}
          options={endKinds.map((kind) => ({ value: kind, label: t(`form.endKinds.${kind}`) }))}
          onChange={(value) => {
            const ends = endKinds.find((candidate) => candidate === value);
            if (ends !== undefined) onChange({ ...repeat, ends });
          }}
        />
      </div>
      {repeats && repeat.ends === "on" ? (
        <Input
          type="date"
          label={t("form.endDate")}
          min={dueDate}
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
          label={t("form.endTimes")}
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
  onChange,
}: {
  readonly repeat: RepeatDraft;
  readonly onChange: (repeat: RepeatDraft) => void;
}) {
  const { t, i18n } = useTranslation("tasks");
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5 sm:col-span-2">
      <span id={labelId} className="type-label text-fg-1">
        {t("form.weekdays")}
      </span>
      <div className="flex flex-wrap gap-2">
        {weekdayNames(i18n.language).map((name, index) => {
          const weekday = index + 1;
          return (
            <Tag
              key={name}
              selected={repeat.weekdays.includes(weekday)}
              onClick={() => {
                onChange(toggleWeekday(repeat, weekday));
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
