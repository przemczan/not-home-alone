import {
  problemTypes,
  reminderMinutesBeforeChoices,
  TIME_OF_DAY_PATTERN,
  type ReminderMinutesBefore,
  type TaskReminderSetting,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Section,
  Select,
  useToast,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useId, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNotificationSettings } from "../../api/notification-settings.ts";
import { useSetTaskReminderSetting, useTaskReminderSetting } from "../../api/tasks.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/**
 * The member's reminder setting for the tasks given to them, at the top of the Tasks card in
 * Account › Notifications (docs/tasks/decisions/0012-reminders-as-built.md): when a task with only
 * a date reminds on its day, and how long before its due moment a timed task reminds. It is a
 * Section with one card that saves on its own, as settings do (spec.md › Forms).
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

/**
 * Which time zone the time follows, the member's own, named once the notification settings the
 * page around it loads are there, and where to change it.
 */
function TimeZoneNote() {
  const { t } = useTranslation("tasks");
  const settings = useNotificationSettings();
  const zone = settings.data?.timeZone;
  return (
    <>
      {zone === undefined
        ? t("reminderSetting.timeZone")
        : // A zone as people read it: `America/New York`, not `America/New_York`.
          t("reminderSetting.timeZoneNamed", { zone: zone.replaceAll("_", " ") })}{" "}
      <Link
        to="/account/profile"
        className="relative cursor-pointer text-indicator underline hit-area hover:text-foreground"
      >
        {t("reminderSetting.changeTimeZone")}
      </Link>
    </>
  );
}

/** The time and the choice, saved together by the card's Save reminders. */
function ReminderSettingForm({ setting }: { readonly setting: TaskReminderSetting }) {
  const { t } = useTranslation("tasks");
  const formId = useId();
  const toast = useToast();
  const setSetting = useSetTaskReminderSetting();
  const [dayTime, setDayTime] = useState(setting.dayTime);
  const [minutesBefore, setMinutesBefore] = useState<ReminderMinutesBefore>(setting.minutesBefore);
  const [checked, setChecked] = useState(false);

  const timeValid = TIME_OF_DAY_PATTERN.test(dayTime);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    setSetting.reset();
    if (!timeValid || setSetting.isPending) return;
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
    <div className="px-4 pt-4">
      <Section title={t("reminderSetting.title")} description={<TimeZoneNote />}>
        {/*
          In the Tasks card a Card draws a hairline rather than a box of its own; it reaches the
          card's edges, as the rows under it do, and its fields line up with the title above.
        */}
        <Card
          padding="sm"
          className="-mx-4"
          footer={
            <div className="flex justify-end">
              <Button type="submit" form={formId} loading={setSetting.isPending}>
                {t("reminderSetting.save")}
              </Button>
            </div>
          }
        >
          <form id={formId} onSubmit={submit} noValidate>
            <fieldset
              disabled={setSetting.isPending}
              className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
            >
              <Field
                label={t("reminderSetting.dayTime")}
                width="sm"
                error={checked && !timeValid ? t("reminderSetting.invalidTime") : undefined}
              >
                <Input
                  type="time"
                  value={dayTime}
                  onChange={(event) => {
                    setDayTime(event.target.value);
                  }}
                />
              </Field>
              <Field label={t("reminderSetting.minutesBefore")} width="md">
                <Select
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
              </Field>
              {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
            </fieldset>
          </form>
        </Card>
      </Section>
    </div>
  );
}
