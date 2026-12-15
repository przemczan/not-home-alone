import {
  dayReminderDaysChoices,
  defaultCalendarReminderSettings,
  OWN_REMINDERS_MAX,
  TIME_OF_DAY_PATTERN,
  timedReminderMinutesChoices,
  type CalendarEvent,
  type EventReminderChoice,
  type OwnReminders,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  FormDialog,
  Icon,
  IconButton,
  Input,
  Select,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useMyEventReminders,
  useResetMyEventReminders,
  useSetMyEventReminders,
} from "../../api/calendar.ts";
import { eventErrorText } from "./event-parts.tsx";
import {
  choicesText,
  daysLabel,
  isDaysChoice,
  isMinutesChoice,
  minutesLabel,
} from "./reminder-texts.ts";

/**
 * The member's own reminders on the event (docs/calendar/decisions/0005-reminders.md): the ones
 * the occurrence shown gives them, and Change, which opens them in a FormDialog, Turn off and Use my
 * default. Anyone who sees the event may set their own; on a repeating event they apply to every
 * repeat.
 */
export function MyReminders({ event }: { readonly event: CalendarEvent }) {
  const { t } = useTranslation("calendar");
  const occurrence = event.occurrence ?? undefined;
  const reminders = useMyEventReminders(event.id, occurrence);
  const setReminders = useSetMyEventReminders(event.id, occurrence);
  const resetReminders = useResetMyEventReminders(event.id, occurrence);
  const [editing, setEditing] = useState(false);

  const failed = setReminders.isError
    ? setReminders.error
    : resetReminders.isError
      ? resetReminders.error
      : undefined;
  const busy = setReminders.isPending || resetReminders.isPending;

  return (
    <Card title={t("reminders.mine.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        {reminders.isError ? (
          <Alert tone="danger">{t("reminders.mine.loadFailed")}</Alert>
        ) : !reminders.isSuccess ? null : (
          <>
            <p className="m-0 type-body text-foreground">{summaryText(reminders.data, t)}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                iconLeft={<Icon name="pencil" size={14} />}
                disabled={busy}
                onClick={() => {
                  setReminders.reset();
                  resetReminders.reset();
                  setEditing(true);
                }}
              >
                {t("reminders.mine.change")}
              </Button>
              {reminders.data.own?.length === 0 ? null : (
                <Button
                  variant="secondary"
                  loading={setReminders.isPending && !editing}
                  disabled={busy}
                  onClick={() => {
                    resetReminders.reset();
                    setReminders.mutate([]);
                  }}
                >
                  {t("reminders.mine.turnOff")}
                </Button>
              )}
              {reminders.data.own === null ? null : (
                <Button
                  variant="ghost"
                  loading={resetReminders.isPending}
                  disabled={busy}
                  onClick={() => {
                    setReminders.reset();
                    resetReminders.mutate();
                  }}
                >
                  {t("reminders.mine.useDefault")}
                </Button>
              )}
            </div>
            {editing ? (
              <RemindersDialog
                reminders={reminders.data}
                pending={setReminders.isPending}
                error={
                  setReminders.isError ? (
                    <Alert tone="danger">
                      {eventErrorText(setReminders.error, t, t("reminders.mine.saveFailed"))}
                    </Alert>
                  ) : null
                }
                onSave={(choices) => {
                  resetReminders.reset();
                  setReminders.mutate(choices, {
                    onSuccess: () => {
                      setEditing(false);
                    },
                  });
                }}
                onCancel={() => {
                  setReminders.reset();
                  setEditing(false);
                }}
              />
            ) : null}
          </>
        )}
        {/* While the dialog is open, it shows its own save's failure. */}
        {failed === undefined || editing ? null : (
          <Alert tone="danger">{eventErrorText(failed, t, t("reminders.mine.saveFailed"))}</Alert>
        )}
        {event.repeat === null ? null : (
          <p className="m-0 inline-flex items-center gap-1 type-caption text-subtle-foreground">
            <Icon name="repeat" size={14} />
            {t("reminders.mine.everyRepeat")}
          </p>
        )}
      </div>
    </Card>
  );
}

/** The reminders the occurrence shown gives the member, and where they come from. */
function summaryText(reminders: OwnReminders, t: TFunction<"calendar">): string {
  const { source, choices } = reminders.effective;
  if (source === "own") {
    return choices.length === 0
      ? t("reminders.mine.off")
      : t("reminders.mine.own", { list: choicesText(choices, t) });
  }
  if (source === "default") return t("reminders.mine.default", { list: choicesText(choices, t) });
  if (source === "birthday") {
    return t("reminders.mine.birthday", { list: choicesText(choices, t) });
  }
  return t("reminders.mine.none");
}

/** A reminder as the editor holds it: its minutes or days before, and the time of a day one. */
interface ReminderRow {
  readonly key: number;
  readonly before: string;
  readonly time: string;
}

/** The time a new all-day reminder starts at. */
const DEFAULT_DAY_TIME = defaultCalendarReminderSettings.allDay?.time ?? "18:00";

/** The rows the editor opens with: the reminders the member gets now, or their default's own. */
function startingRows(reminders: OwnReminders): ReminderRow[] {
  const timed = reminders.kind === "timed";
  const shown = (reminders.own ?? reminders.effective.choices).filter(
    (choice) => "minutesBefore" in choice === timed,
  );
  const rows = shown
    .slice(0, OWN_REMINDERS_MAX)
    .map((choice, index) =>
      "minutesBefore" in choice
        ? { key: index, before: String(choice.minutesBefore), time: DEFAULT_DAY_TIME }
        : { key: index, before: String(choice.daysBefore), time: choice.time },
    );
  if (rows.length > 0) return rows;
  return [
    timed
      ? {
          key: 0,
          before: String(defaultCalendarReminderSettings.timed?.minutesBefore ?? 60),
          time: DEFAULT_DAY_TIME,
        }
      : {
          key: 0,
          before: String(defaultCalendarReminderSettings.allDay?.daysBefore ?? 1),
          time: DEFAULT_DAY_TIME,
        },
  ];
}

/** A row as the reminder saved, for the occurrence's kind. */
function rowChoice(row: ReminderRow, timed: boolean): EventReminderChoice | undefined {
  const before = Number(row.before);
  if (timed) return isMinutesChoice(before) ? { minutesBefore: before } : undefined;
  return isDaysChoice(before) ? { daysBefore: before, time: row.time } : undefined;
}

/**
 * Up to 3 reminders from the times the occurrence's kind offers, in a FormDialog: minutes before a
 * timed event, or a day and time before an all-day one; each different. Rendered only while open,
 * starting from the reminders the member gets now.
 */
function RemindersDialog({
  reminders,
  pending,
  error,
  onSave,
  onCancel,
}: {
  readonly reminders: OwnReminders;
  readonly pending: boolean;
  /** The save's failure, an Alert above the actions. */
  readonly error: ReactNode;
  readonly onSave: (choices: EventReminderChoice[]) => void;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation("calendar");
  const timed = reminders.kind === "timed";
  const [rows, setRows] = useState(() => startingRows(reminders));
  const [checked, setChecked] = useState(false);

  const options = timed
    ? timedReminderMinutesChoices.map((choice) => ({
        value: String(choice),
        label: minutesLabel(choice, t),
      }))
    : dayReminderDaysChoices.map((choice) => ({
        value: String(choice),
        label: daysLabel(choice, t),
      }));
  const choices = rows.map((row) => rowChoice(row, timed));
  const timesValid = timed || rows.every((row) => TIME_OF_DAY_PATTERN.test(row.time));
  const keys = rows.map((row) => (timed ? row.before : `${row.before}@${row.time}`));
  const distinct = new Set(keys).size === keys.length;

  function change(key: number, next: Partial<ReminderRow>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...next } : row)));
  }

  function add() {
    setRows((current) => {
      // The first time not chosen yet, so the new row is never the same as another.
      const unused = options.find((option) => current.every((row) => row.before !== option.value));
      return [
        ...current,
        {
          key: Math.max(-1, ...current.map((row) => row.key)) + 1,
          before: (unused ?? options[0])?.value ?? "0",
          time: current.at(-1)?.time ?? DEFAULT_DAY_TIME,
        },
      ];
    });
  }

  function submit() {
    setChecked(true);
    if (!timesValid || !distinct) return;
    const saved = choices.filter((choice) => choice !== undefined);
    onSave(saved);
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("reminders.mine.editorTitle")}
      description={t("reminders.mine.editorHint", { count: OWN_REMINDERS_MAX })}
      primary={{ label: t("reminders.mine.save"), loading: pending }}
      cancelLabel={t("reminders.mine.cancel")}
      closeLabel={t("reminders.mine.close")}
      error={error}
      onSubmit={submit}
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {rows.map((row, index) => {
          const number = index + 1;
          return (
            <li key={row.key} className="flex min-w-0 items-end gap-2">
              <div
                className={
                  timed ? "min-w-0 flex-1" : "grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2"
                }
              >
                <Select
                  label={t("reminders.mine.reminder", { number })}
                  value={row.before}
                  options={options}
                  onChange={(before) => {
                    change(row.key, { before });
                  }}
                />
                {timed ? null : (
                  <Input
                    type="time"
                    label={t("reminders.mine.reminderTime", { number })}
                    value={row.time}
                    onChange={(event) => {
                      change(row.key, { time: event.target.value });
                    }}
                    error={
                      checked && !TIME_OF_DAY_PATTERN.test(row.time)
                        ? t("reminders.invalidTime")
                        : undefined
                    }
                  />
                )}
              </div>
              {rows.length > 1 ? (
                <IconButton
                  label={t("reminders.mine.remove", { number })}
                  icon={<Icon name="x" size={16} />}
                  onClick={() => {
                    setRows((current) => current.filter((other) => other.key !== row.key));
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {rows.length < OWN_REMINDERS_MAX ? (
        <div>
          <Button variant="ghost" iconLeft={<Icon name="plus" size={14} />} onClick={add}>
            {t("reminders.mine.add")}
          </Button>
        </div>
      ) : null}
      {checked && !distinct ? <Alert tone="danger">{t("reminders.mine.same")}</Alert> : null}
    </FormDialog>
  );
}
