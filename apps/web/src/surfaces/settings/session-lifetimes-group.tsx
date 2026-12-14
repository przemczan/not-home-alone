import type { SessionLifetimes } from "@nothomealone/contracts";
import { Alert, Button, Input } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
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
import { SettingsGroup } from "./settings-group.tsx";

/** Settings › Sign-in › Session lifetimes, loaded on its own. */
export function SessionLifetimesGroup() {
  const { t } = useTranslation();
  const lifetimes = useSessionLifetimes();
  return (
    <SettingsGroup
      title={t("settings.signIn.lifetimes.title")}
      description={t("settings.signIn.lifetimes.description")}
    >
      {lifetimes.isError ? (
        <Alert tone="danger">{t("settings.signIn.lifetimes.loadFailed")}</Alert>
      ) : null}
      {lifetimes.isSuccess ? <SessionLifetimesForm lifetimes={lifetimes.data} /> : null}
    </SettingsGroup>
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

/**
 * The four lifetimes: a member's own device in days, a shared one in hours and minutes. Saving
 * needs a recent sign-in, which the confirm-sign-in dialog asks for.
 */
function SessionLifetimesForm({ lifetimes }: { readonly lifetimes: SessionLifetimes }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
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

  function edit(change: Partial<LifetimeFields>) {
    setFields((current) => ({ ...current, ...change }));
    changeLifetimes.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    const toSave = checkedLifetimes(checks);
    if (toSave === undefined) return;
    changeLifetimes.mutate(toSave, {
      onSuccess: (saved) => {
        setFields(fieldsOf(saved, language));
        setChecked(false);
      },
    });
  }

  const daysError = "settings.signIn.lifetimes.notANumberDays";
  const hoursError = "settings.signIn.lifetimes.notANumberHours";
  const saveError = securitySaveError(changeLifetimes.error, t);

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-5">
      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <legend className="mb-3 p-0 type-card-title text-foreground">
          {t("settings.signIn.lifetimes.own.title")}
        </legend>
        <Input
          label={t("settings.signIn.lifetimes.idle")}
          inputMode="decimal"
          autoComplete="off"
          suffix={t("settings.signIn.lifetimes.days")}
          value={fields.ownIdleDays}
          onChange={(event) => {
            edit({ ownIdleDays: event.target.value });
          }}
          hint={t("settings.signIn.lifetimes.own.idleHint")}
          error={errorOf(checks.ownIdleMinutes, daysError)}
        />
        <Input
          label={t("settings.signIn.lifetimes.max")}
          inputMode="decimal"
          autoComplete="off"
          suffix={t("settings.signIn.lifetimes.days")}
          value={fields.ownMaxDays}
          onChange={(event) => {
            edit({ ownMaxDays: event.target.value });
          }}
          hint={t("settings.signIn.lifetimes.own.maxHint")}
          error={errorOf(checks.ownMaxMinutes, daysError)}
        />
      </fieldset>
      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <legend className="mb-3 p-0 type-card-title text-foreground">
          {t("settings.signIn.lifetimes.shared.title")}
        </legend>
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
      </fieldset>
      {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
      {changeLifetimes.isSuccess ? (
        <Alert tone="success">{t("settings.signIn.lifetimes.saved")}</Alert>
      ) : null}
      <div>
        <Button type="submit" disabled={changeLifetimes.isPending}>
          {t("settings.security.save")}
        </Button>
      </div>
    </form>
  );
}

interface HoursAndMinutesFieldsProps {
  /** What the pair sets, such as "Ends when unused for": the pair's group is named by it. */
  readonly label: string;
  readonly value: HoursAndMinutes;
  readonly onChange: (value: HoursAndMinutes) => void;
  readonly hint: string;
  readonly error: string | undefined;
}

/** One lifetime typed as hours and minutes side by side; the error goes under the hours. */
function HoursAndMinutesFields({
  label,
  value,
  onChange,
  hint,
  error,
}: HoursAndMinutesFieldsProps) {
  const { t } = useTranslation();
  const hintId = useId();
  return (
    <fieldset aria-describedby={hintId} className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-2 p-0 type-label text-foreground">{label}</legend>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Input
          label={t("settings.signIn.lifetimes.hoursLabel")}
          inputMode="numeric"
          autoComplete="off"
          suffix={t("settings.signIn.lifetimes.hours")}
          value={value.hours}
          onChange={(event) => {
            onChange({ ...value, hours: event.target.value });
          }}
          error={error}
        />
        <Input
          label={t("settings.signIn.lifetimes.minutesLabel")}
          inputMode="numeric"
          autoComplete="off"
          suffix={t("settings.signIn.lifetimes.minutes")}
          value={value.minutes}
          onChange={(event) => {
            onChange({ ...value, minutes: event.target.value });
          }}
        />
      </div>
      <p id={hintId} className="m-0 type-body-sm text-muted-foreground">
        {hint}
      </p>
    </fieldset>
  );
}
