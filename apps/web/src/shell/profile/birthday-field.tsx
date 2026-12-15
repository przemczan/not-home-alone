import {
  BIRTHDAY_YEAR_MIN,
  daysInMonth,
  isCalendarDate,
  type Birthday,
} from "@nothomealone/contracts";
import { FieldRow, Input, Select } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { monthNames, turningAge } from "./birthday.ts";

/** The birthday as the form holds it: each part as text, empty when not chosen. */
export interface BirthdayDraft {
  readonly day: string;
  readonly month: string;
  readonly year: string;
}

export function draftOf(birthday: Birthday | null): BirthdayDraft {
  return {
    day: birthday === null ? "" : String(birthday.day),
    month: birthday === null ? "" : String(birthday.month),
    year: birthday?.year === undefined ? "" : String(birthday.year),
  };
}

/** Why the draft isn't a birthday: a day or month missing, a year out of range, a day the month hasn't. */
export type BirthdayProblem = "incomplete" | "year" | "noSuchDay";

export type BirthdayCheck =
  { readonly birthday: Birthday | null } | { readonly problem: BirthdayProblem };

/** The birthday the draft holds, null when it is empty, or what is wrong with it. */
export function checkBirthday(draft: BirthdayDraft, today: Date): BirthdayCheck {
  const yearText = draft.year.trim();
  if (draft.day === "" && draft.month === "" && yearText === "") return { birthday: null };
  if (draft.day === "" || draft.month === "") return { problem: "incomplete" };
  const day = Number(draft.day);
  const month = Number(draft.month);
  let year: number | undefined;
  if (yearText !== "") {
    year = /^\d{4}$/.test(yearText) ? Number(yearText) : Number.NaN;
    if (!(year >= BIRTHDAY_YEAR_MIN && year <= today.getFullYear())) return { problem: "year" };
  }
  const birthday = year === undefined ? { day, month } : { day, month, year };
  if (!isCalendarDate(birthday)) return { problem: "noSuchDay" };
  return { birthday };
}

/** Whether two birthdays are the same day, month and year. */
export function sameBirthday(a: Birthday | null, b: Birthday | null): boolean {
  if (a === null || b === null) return a === b;
  return a.day === b.day && a.month === b.month && a.year === b.year;
}

interface BirthdayFieldProps {
  readonly draft: BirthdayDraft;
  readonly onChange: (draft: BirthdayDraft) => void;
  /** Whether the form was submitted, so a missing part counts as an error. */
  readonly checked: boolean;
  readonly today: Date;
}

/**
 * The birthday (docs/accounts-and-access/decisions/0020-profile-birthday.md): a day and a month,
 * and an optional year that shows everyone the age the member turns.
 */
export function BirthdayField({ draft, onChange, checked, today }: BirthdayFieldProps) {
  const { t, i18n } = useTranslation("accounts");
  const headingId = useId();
  const check = checkBirthday(draft, today);
  const problem = "problem" in check ? check.problem : undefined;
  // A day the month hasn't shows at once; the rest once the form is submitted.
  const shownProblem = problem === "noSuchDay" || checked ? problem : undefined;

  const month = draft.month === "" ? undefined : Number(draft.month);
  const year = /^\d{4}$/.test(draft.year.trim()) ? Number(draft.year.trim()) : undefined;
  const days = month === undefined ? 31 : daysInMonth(month, year);
  // A day chosen before the month stays shown, so the member sees what to change.
  const chosenDay = draft.day === "" ? 0 : Number(draft.day);
  const dayCount = Math.max(days, chosenDay);
  const notSet = { value: "", label: t("profile.birthday.notSet") };
  const age =
    "birthday" in check && check.birthday !== null ? turningAge(check.birthday, today) : undefined;

  const dayError =
    shownProblem === "noSuchDay"
      ? t("profile.birthday.noSuchDay")
      : shownProblem === "incomplete" && draft.day === ""
        ? t("profile.birthday.dayMissing")
        : undefined;
  const monthError =
    shownProblem === "incomplete" && draft.month === ""
      ? t("profile.birthday.monthMissing")
      : undefined;

  return (
    <div role="group" aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <span id={headingId} className="type-label text-foreground">
        {t("profile.birthday.label")}
        <span className="ml-1 font-normal text-subtle-foreground">
          {t("profile.birthday.optional")}
        </span>
      </span>
      {/* Day, month and year side by side, the year under them when a phone has no room. */}
      <FieldRow className="flex-wrap gap-y-3">
        <Select
          label={t("profile.birthday.day")}
          className="w-field-xs max-w-full"
          value={draft.day}
          onChange={(day) => {
            onChange({ ...draft, day });
          }}
          options={[notSet, ...Array.from({ length: dayCount }, (_, index) => String(index + 1))]}
          {...errorProp(dayError)}
        />
        <Select
          label={t("profile.birthday.month")}
          className="w-field-md max-w-full"
          value={draft.month}
          onChange={(chosen) => {
            onChange({ ...draft, month: chosen });
          }}
          options={[
            notSet,
            ...monthNames(i18n.language).map((name, index) => ({
              value: String(index + 1),
              label: name,
            })),
          ]}
          {...errorProp(monthError)}
        />
        <Input
          label={t("profile.birthday.year")}
          className="w-field-xs max-w-full"
          inputMode="numeric"
          autoComplete="bday-year"
          value={draft.year}
          onChange={(event) => {
            onChange({ ...draft, year: event.target.value });
          }}
          error={
            shownProblem === "year"
              ? t("profile.birthday.yearInvalid", {
                  min: BIRTHDAY_YEAR_MIN,
                  max: today.getFullYear(),
                })
              : undefined
          }
        />
      </FieldRow>
      <p className="m-0 type-body-sm text-muted-foreground">
        {age === undefined
          ? t("profile.birthday.hint")
          : t("profile.birthday.turns", { count: age })}
      </p>
    </div>
  );
}

/** A Select's `error`, left out when there is none. */
function errorProp(error: string | undefined): { error?: string } {
  return error === undefined ? {} : { error };
}
