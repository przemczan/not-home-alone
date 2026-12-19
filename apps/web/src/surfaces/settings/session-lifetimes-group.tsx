import type { SessionLifetimes } from "@nothomealone/contracts";
import { Field, FieldGroup, FieldRow, Input, useToast } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeSessionLifetimes, useSessionLifetimes } from "../../api/security-settings.ts";
import { formatDuration } from "../../shell/units.ts";
import { securitySaveError } from "./security-settings-form.ts";
import {
  checkedLifetimes,
  checkLifetimes,
  daysInputValue,
  hoursAndMinutesInputValues,
  parseDays,
  parseHoursAndMinutes,
  type LifetimeCheck,
} from "./session-lifetimes-form.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/** Settings › Sign-in › Session lifetimes, loaded on its own. */
export function SessionLifetimesGroup() {
  const { t } = useTranslation();
  const lifetimes = useSessionLifetimes();
  return lifetimes.isSuccess ? (
    <SessionLifetimesForm lifetimes={lifetimes.data} />
  ) : (
    <SettingsLoadState
      title={t("settings.signIn.lifetimes.title")}
      description={t("settings.signIn.lifetimes.description")}
      query={lifetimes}
      loadFailed={t("settings.signIn.lifetimes.loadFailed")}
      rows={4}
    />
  );
}

/** A shared-device lifetime as its two fields hold it. */
interface HoursAndMinutes {
  readonly hours: string;
  readonly minutes: string;
}

interface LifetimeFields {
  readonly ownIdleDays: string;
  readonly ownMaxDays: string;
  readonly sharedIdle: HoursAndMinutes;
  readonly sharedMax: HoursAndMinutes;
}

function fieldsOf(lifetimes: SessionLifetimes, language: string): LifetimeFields {
  return {
    ownIdleDays: daysInputValue(lifetimes.ownIdleMinutes, language),
    ownMaxDays: daysInputValue(lifetimes.ownMaxMinutes, language),
    sharedIdle: hoursAndMinutesInputValues(lifetimes.sharedIdleMinutes),
    sharedMax: hoursAndMinutesInputValues(lifetimes.sharedMaxMinutes),
  };
}

/** Side by side from 768px; stacked on a phone, where the two labels wouldn't fit a row. */
const lifetimeRow = "max-md:flex-col max-md:gap-4";

/**
 * The four lifetimes: a member's own device in days, a shared one in hours and minutes. Saving
 * needs a recent sign-in, which the confirm-sign-in dialog asks for.
 */
function SessionLifetimesForm({ lifetimes }: { readonly lifetimes: SessionLifetimes }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const toast = useToast();
  const changeLifetimes = useChangeSessionLifetimes();
  const [fields, setFields] = useState(() => fieldsOf(lifetimes, language));
  const [checked, setChecked] = useState(false);

  const checks = checkLifetimes({
    ownIdleMinutes: parseDays(fields.ownIdleDays),
    ownMaxMinutes: parseDays(fields.ownMaxDays),
    sharedIdleMinutes: parseHoursAndMinutes(fields.sharedIdle.hours, fields.sharedIdle.minutes),
    sharedMaxMinutes: parseHoursAndMinutes(fields.sharedMax.hours, fields.sharedMax.minutes),
  });

  function errorOf(check: LifetimeCheck, notANumberKey: string): string | undefined {
    if (!checked || "value" in check) return undefined;
    if (check.problem === "notANumber") return t(notANumberKey);
    return t("settings.signIn.lifetimes.outOfRange", {
      min: formatDuration(check.bounds.min, language),
      max: formatDuration(check.bounds.max, language),
    });
  }

  // An edit clears the last save's error, so it never stands beside values not yet saved.
  function edit(change: Partial<LifetimeFields>) {
    setFields((current) => ({ ...current, ...change }));
    changeLifetimes.reset();
  }

  function submit() {
    setChecked(true);
    const toSave = checkedLifetimes(checks);
    if (toSave === undefined) return;
    changeLifetimes.mutate(toSave, {
      onSuccess: (saved) => {
        setFields(fieldsOf(saved, language));
        setChecked(false);
        toast.show({ tone: "success", title: t("settings.signIn.lifetimes.saved") });
      },
    });
  }

  const daysError = "settings.signIn.lifetimes.notANumberDays";
  const hoursError = "settings.signIn.lifetimes.notANumberHours";
  const days = <Unit>{t("settings.signIn.lifetimes.days")}</Unit>;

  return (
    <SettingsFormSection
      title={t("settings.signIn.lifetimes.title")}
      description={t("settings.signIn.lifetimes.description")}
      saving={changeLifetimes.isPending}
      error={securitySaveError(changeLifetimes.error, t)}
      onSubmit={submit}
    >
      <FieldGroup legend={t("settings.signIn.lifetimes.own.title")}>
        <FieldRow className={lifetimeRow}>
          <Field
            label={t("settings.signIn.lifetimes.idle")}
            hint={t("settings.signIn.lifetimes.own.idleHint")}
            error={errorOf(checks.ownIdleMinutes, daysError)}
          >
            <Input
              className="w-field-xs max-w-full"
              inputMode="decimal"
              autoComplete="off"
              suffix={days}
              value={fields.ownIdleDays}
              onChange={(event) => {
                edit({ ownIdleDays: event.target.value });
              }}
            />
          </Field>
          <Field
            label={t("settings.signIn.lifetimes.max")}
            hint={t("settings.signIn.lifetimes.own.maxHint")}
            error={errorOf(checks.ownMaxMinutes, daysError)}
          >
            <Input
              className="w-field-xs max-w-full"
              inputMode="decimal"
              autoComplete="off"
              suffix={days}
              value={fields.ownMaxDays}
              onChange={(event) => {
                edit({ ownMaxDays: event.target.value });
              }}
            />
          </Field>
        </FieldRow>
      </FieldGroup>
      <FieldGroup legend={t("settings.signIn.lifetimes.shared.title")}>
        <FieldRow className={lifetimeRow}>
          <HoursAndMinutesFields
            label={t("settings.signIn.lifetimes.idle")}
            value={fields.sharedIdle}
            onChange={(sharedIdle) => {
              edit({ sharedIdle });
            }}
            hint={t("settings.signIn.lifetimes.shared.idleHint")}
            error={errorOf(checks.sharedIdleMinutes, hoursError)}
          />
          <HoursAndMinutesFields
            label={t("settings.signIn.lifetimes.max")}
            value={fields.sharedMax}
            onChange={(sharedMax) => {
              edit({ sharedMax });
            }}
            hint={t("settings.signIn.lifetimes.shared.maxHint")}
            error={errorOf(checks.sharedMaxMinutes, hoursError)}
          />
        </FieldRow>
      </FieldGroup>
    </SettingsFormSection>
  );
}

/** A unit after the number, inside the input's box. */
function Unit({ children }: { readonly children: string }) {
  return <span className="type-body-sm text-subtle-foreground">{children}</span>;
}

interface HoursAndMinutesFieldsProps {
  /** What the pair sets, such as "Ends when unused for": the pair's group is named by it. */
  readonly label: string;
  readonly value: HoursAndMinutes;
  readonly onChange: (value: HoursAndMinutes) => void;
  readonly hint: string;
  readonly error: string | undefined;
}

/**
 * One lifetime typed as hours and minutes side by side, laid out as one Field: the label, the two
 * boxes with their units, then the hint, or the error, which goes with the hours.
 */
function HoursAndMinutesFields({
  label,
  value,
  onChange,
  hint,
  error,
}: HoursAndMinutesFieldsProps) {
  const { t } = useTranslation();
  const messageId = useId();
  return (
    <fieldset
      aria-describedby={messageId}
      className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0"
    >
      {/* A legend can't be a flex item: its float keeps it in the fieldset's flow. */}
      <legend className="float-left mb-1.5 w-full p-0 type-label text-foreground">{label}</legend>
      <div className="flex min-w-0 gap-2">
        <Input
          aria-label={t("settings.signIn.lifetimes.hoursLabel")}
          className="w-field-xs max-w-full"
          inputMode="numeric"
          autoComplete="off"
          suffix={<Unit>{t("settings.signIn.lifetimes.hours")}</Unit>}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : messageId}
          value={value.hours}
          onChange={(event) => {
            onChange({ ...value, hours: event.target.value });
          }}
        />
        <Input
          aria-label={t("settings.signIn.lifetimes.minutesLabel")}
          className="w-field-xs max-w-full"
          inputMode="numeric"
          autoComplete="off"
          suffix={<Unit>{t("settings.signIn.lifetimes.minutes")}</Unit>}
          value={value.minutes}
          onChange={(event) => {
            onChange({ ...value, minutes: event.target.value });
          }}
        />
      </div>
      <p
        id={messageId}
        className={
          error === undefined
            ? "m-0 type-caption text-subtle-foreground"
            : "m-0 type-caption text-destructive-text"
        }
      >
        {error ?? hint}
      </p>
    </fieldset>
  );
}
