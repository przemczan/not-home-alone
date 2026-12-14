import {
  problemTypes,
  reminderMinutesBeforeChoices,
  TIME_OF_DAY_PATTERN,
  type ReminderMinutesBefore,
  type TaskReminderSetting,
} from "@nothomealone/contracts";
import { Alert, Button, Input, Select, useToast } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSetTaskReminderSetting, useTaskReminderSetting } from "../../api/tasks.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/**
 * The member's reminder setting for the tasks given to them, at the top of the Tasks card in
 * Account › Notifications (docs/tasks/decisions/0012-reminders-as-built.md): when a task with only
 * a date reminds on its day, and how long before its due moment a timed task reminds.
 */
export function ReminderSettingSection() {
  const { t } = useTranslation("tasks");
  const setting = useTaskReminderSetting();
  if (setting.isError) {
    return (
      <div className="px-4 py-4">
        <Alert tone="danger">{t("reminderSetting.loadFailed")}</Alert>
      </div>
    );
  }
  if (!setting.isSuccess) return null;
  return <ReminderSettingForm setting={setting.data} />;
}

/** A choice's words: at the due time, or so many minutes, hours or days before. */
function choiceLabel(minutes: ReminderMinutesBefore, t: TFunction<"tasks">): string {
  if (minutes === 0) return t("reminderSetting.atDueTime");
  if (minutes % 1440 === 0) return t("reminderSetting.days", { count: minutes / 1440 });
  if (minutes % 60 === 0) return t("reminderSetting.hours", { count: minutes / 60 });
  return t("reminderSetting.minutes", { count: minutes });
}

function isChoice(value: number): value is ReminderMinutesBefore {
  return reminderMinutesBeforeChoices.some((choice) => choice === value);
}

/** The time and the choice, saved together. */
function ReminderSettingForm({ setting }: { readonly setting: TaskReminderSetting }) {
  const { t } = useTranslation("tasks");
  const toast = useToast();
  const setSetting = useSetTaskReminderSetting();
  const [dayTime, setDayTime] = useState(setting.dayTime);
  const [minutesBefore, setMinutesBefore] = useState<ReminderMinutesBefore>(setting.minutesBefore);
  const [checked, setChecked] = useState(false);

  const timeValid = TIME_OF_DAY_PATTERN.test(dayTime);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    setSetting.reset();
    if (!timeValid) return;
    setSetting.mutate(
      { dayTime, minutesBefore },
      {
        onSuccess: (saved) => {
          setDayTime(saved.dayTime);
          setMinutesBefore(saved.minutesBefore);
          setChecked(false);
          toast.show({ tone: "success", title: t("reminderSetting.saved") });
        },
      },
    );
  }

  const saveError =
    setSetting.error === null
      ? undefined
      : problemTypeOf(setSetting.error) === problemTypes.validationFailed
        ? t("reminderSetting.invalid")
        : t(commonErrorKey(setSetting.error), { ns: "common" });

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4 px-4 py-4">
      <h3 className="m-0 type-body font-semibold text-foreground">{t("reminderSetting.title")}</h3>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          type="time"
          label={t("reminderSetting.dayTime")}
          value={dayTime}
          onChange={(event) => {
            setDayTime(event.target.value);
          }}
          error={checked && !timeValid ? t("reminderSetting.invalidTime") : undefined}
        />
        <Select
          label={t("reminderSetting.minutesBefore")}
          value={String(minutesBefore)}
          options={reminderMinutesBeforeChoices.map((choice) => ({
            value: String(choice),
            label: choiceLabel(choice, t),
          }))}
          onChange={(value) => {
            const minutes = Number(value);
            if (isChoice(minutes)) setMinutesBefore(minutes);
          }}
        />
      </div>
      <p className="m-0 type-caption text-subtle-foreground">
        {t("reminderSetting.timeZone")}{" "}
        <Link
          to="/account/profile"
          className="text-indicator underline hover:text-foreground focus-visible:shadow-focus"
        >
          {t("reminderSetting.changeTimeZone")}
        </Link>
      </p>
      {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
      <div>
        <Button type="submit" loading={setSetting.isPending}>
          {t("reminderSetting.save")}
        </Button>
      </div>
    </form>
  );
}
