import {
  dayReminderDaysChoices,
  problemTypes,
  TIME_OF_DAY_PATTERN,
  timedReminderMinutesChoices,
  type CalendarReminderSettings,
  type DayReminderChoice,
} from "@nothomealone/contracts";
import { Alert, Button, Input, Select, useToast } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCalendarReminderSettings, useSetCalendarReminderSettings } from "../../api/calendar.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { daysLabel, isDaysChoice, isMinutesChoice, minutesLabel } from "./reminder-texts.ts";

/** The value of a select's None. */
const NONE = "none";

/**
 * The member's default calendar reminders, at the top of the Calendar card in Account ›
 * Notifications (docs/calendar/decisions/0005-reminders.md): how long before a timed event they
 * take part in, and on which day and at what time before an all-day one and before every birthday
 * they see, each or none.
 */
export function ReminderSettingsSection() {
  const { t } = useTranslation("calendar");
  const settings = useCalendarReminderSettings();
  if (settings.isError) {
    return (
      <div className="px-4 py-4">
        <Alert tone="danger">{t("reminders.settings.loadFailed")}</Alert>
      </div>
    );
  }
  if (!settings.isSuccess) return null;
  return <ReminderSettingsForm settings={settings.data} />;
}

/** A day reminder as the form holds it: its day before, or None, and its time, kept under None. */
interface DayRow {
  readonly days: string;
  readonly time: string;
}

/** A default day reminder as its row, at 08:00 while it is none. */
function dayRow(choice: DayReminderChoice | null): DayRow {
  return choice === null
    ? { days: NONE, time: "08:00" }
    : { days: String(choice.daysBefore), time: choice.time };
}

/** A row as the reminder saved: none, or its day before and time. */
function dayChoice(row: DayRow): DayReminderChoice | null {
  const days = Number(row.days);
  return row.days === NONE || !isDaysChoice(days) ? null : { daysBefore: days, time: row.time };
}

/** A row's time is checked only while it reminds. */
function dayRowValid(row: DayRow): boolean {
  return row.days === NONE || TIME_OF_DAY_PATTERN.test(row.time);
}

/** The three defaults, saved together. */
function ReminderSettingsForm({ settings }: { readonly settings: CalendarReminderSettings }) {
  const { t } = useTranslation("calendar");
  const toast = useToast();
  const setSettings = useSetCalendarReminderSettings();
  const [timed, setTimed] = useState(
    settings.timed === null ? NONE : String(settings.timed.minutesBefore),
  );
  const [allDay, setAllDay] = useState(dayRow(settings.allDay));
  const [birthdays, setBirthdays] = useState(dayRow(settings.birthdays));
  const [checked, setChecked] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    setSettings.reset();
    if (!dayRowValid(allDay) || !dayRowValid(birthdays)) return;
    const minutes = Number(timed);
    setSettings.mutate(
      {
        timed: timed === NONE || !isMinutesChoice(minutes) ? null : { minutesBefore: minutes },
        allDay: dayChoice(allDay),
        birthdays: dayChoice(birthdays),
      },
      {
        onSuccess: (saved) => {
          setTimed(saved.timed === null ? NONE : String(saved.timed.minutesBefore));
          setAllDay(saved.allDay === null ? allDay : dayRow(saved.allDay));
          setBirthdays(saved.birthdays === null ? birthdays : dayRow(saved.birthdays));
          setChecked(false);
          toast.show({ tone: "success", title: t("reminders.settings.saved") });
        },
      },
    );
  }

  const none = { value: NONE, label: t("reminders.none") };
  const dayOptions = [
    none,
    ...dayReminderDaysChoices.map((choice) => ({
      value: String(choice),
      label: daysLabel(choice, t),
    })),
  ];
  const saveError =
    setSettings.error === null
      ? undefined
      : problemTypeOf(setSettings.error) === problemTypes.validationFailed
        ? t("reminders.settings.invalid")
        : t(commonErrorKey(setSettings.error), { ns: "common" });

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4 px-4 py-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="m-0 type-body font-semibold text-foreground">
          {t("reminders.settings.title")}
        </h3>
        <p className="m-0 type-body-sm text-muted-foreground">{t("reminders.settings.intro")}</p>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label={t("reminders.settings.timed")}
          value={timed}
          options={[
            none,
            ...timedReminderMinutesChoices.map((choice) => ({
              value: String(choice),
              label: minutesLabel(choice, t),
            })),
          ]}
          onChange={setTimed}
        />
      </div>
      <DayRowFields
        row={allDay}
        options={dayOptions}
        label={t("reminders.settings.allDay")}
        timeLabel={t("reminders.settings.allDayTime")}
        checked={checked}
        onChange={setAllDay}
      />
      <DayRowFields
        row={birthdays}
        options={dayOptions}
        label={t("reminders.settings.birthdays")}
        timeLabel={t("reminders.settings.birthdaysTime")}
        checked={checked}
        onChange={setBirthdays}
      />
      <p className="m-0 type-caption text-subtle-foreground">
        {t("reminders.settings.timeZone")}{" "}
        <Link
          to="/account/profile"
          className="relative cursor-pointer text-indicator underline hit-area hover:text-foreground"
        >
          {t("reminders.settings.changeTimeZone")}
        </Link>
      </p>
      {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
      <div>
        <Button type="submit" loading={setSettings.isPending}>
          {t("reminders.settings.save")}
        </Button>
      </div>
    </form>
  );
}

/** The day before of an all-day or birthday reminder, and its time while it reminds. */
function DayRowFields({
  row,
  options,
  label,
  timeLabel,
  checked,
  onChange,
}: {
  readonly row: DayRow;
  readonly options: { value: string; label: string }[];
  readonly label: string;
  readonly timeLabel: string;
  readonly checked: boolean;
  readonly onChange: (row: DayRow) => void;
}) {
  const { t } = useTranslation("calendar");
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
      <Select
        label={label}
        value={row.days}
        options={options}
        onChange={(days) => {
          onChange({ ...row, days });
        }}
      />
      {row.days === NONE ? null : (
        <Input
          type="time"
          label={timeLabel}
          value={row.time}
          onChange={(event) => {
            onChange({ ...row, time: event.target.value });
          }}
          error={checked && !dayRowValid(row) ? t("reminders.invalidTime") : undefined}
        />
      )}
    </div>
  );
}
