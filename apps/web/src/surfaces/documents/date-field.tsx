import { Field, Input, Tag } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { monthsFrom } from "./expiry.ts";

/** The dates offered beside the input, as most papers last whole years. */
const YEARS_FROM_TODAY = [1, 2, 5, 10] as const;

interface DateFieldProps {
  readonly label: string;
  /** The mark of a date that may be left out, which also offers "No date". */
  readonly optional?: string;
  readonly hint?: string;
  readonly error?: string | undefined;
  /** `YYYY-MM-DD`, or "" for none. */
  readonly value: string;
  readonly today: string;
  readonly onChange: (value: string) => void;
  /** Called with whether what is typed is only part of a date, which reads as no date at all. */
  readonly onIncomplete: (incomplete: boolean) => void;
}

/** A document's date: the browser's own date input, with the usual years from today a press away. */
export function DateField({
  label,
  optional,
  hint,
  error,
  value,
  today,
  onChange,
  onIncomplete,
}: DateFieldProps) {
  const { t } = useTranslation("documents");
  const quickId = useId();
  // A press replaces the input, as clearing its value alone leaves a half-typed date in it.
  const [picks, setPicks] = useState(0);
  const pick = (day: string) => {
    onIncomplete(false);
    onChange(day);
    setPicks((count) => count + 1);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Field label={label} optional={optional} hint={hint} error={error} width="md">
        <Input
          key={picks}
          type="date"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onInput={(event) => {
            onIncomplete(event.currentTarget.validity.badInput);
          }}
          onBlur={(event) => {
            onIncomplete(event.currentTarget.validity.badInput);
          }}
        />
      </Field>
      <div role="group" aria-labelledby={quickId} className="flex flex-wrap items-center gap-2">
        <span id={quickId} className="type-body-sm text-muted-foreground">
          {t("form.fromToday")}
        </span>
        {YEARS_FROM_TODAY.map((years) => {
          const day = monthsFrom(today, years * 12);
          return (
            <Tag
              key={years}
              selected={value === day}
              onClick={() => {
                pick(day);
              }}
            >
              {t("form.years", { count: years })}
            </Tag>
          );
        })}
        {optional === undefined ? null : (
          <Tag
            selected={value === ""}
            onClick={() => {
              pick("");
            }}
          >
            {t("form.noDate")}
          </Tag>
        )}
      </div>
    </div>
  );
}
