import {
  SIGN_IN_FAILURES_PER_HOUR_MAX,
  SIGN_IN_FAILURES_PER_MINUTE_MAX,
  SIGN_IN_FAILURES_PER_MINUTE_MIN,
  type SecuritySettings,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PageHeader } from "@nothomealone/design-system";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeSecuritySettings, useSecuritySettings } from "../../api/security-settings.ts";
import { useSession } from "../../api/session.ts";
import { NotAvailable } from "../../shell/module-gate.tsx";
import { checkWholeNumber, securitySaveError } from "./security-settings-form.ts";
import { SessionLifetimesGroup } from "./session-lifetimes-group.tsx";
import { SettingsGroup } from "./settings-group.tsx";
import { SettingsSections } from "./settings-sections.tsx";

/**
 * Settings › Sign-in: how the server guards signing in. Each group saves on its own: the limits on
 * failed sign-ins, then the session lifetimes; sign-in providers join them later.
 */
export function SignInSettingsPage() {
  const session = useSession();
  const isAdmin = session.data?.signedIn === true && session.data.member.isAdmin;
  return isAdmin ? <SignInSettings /> : <NotAvailable />;
}

function SignInSettings() {
  const { t } = useTranslation();
  const settings = useSecuritySettings();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("settings.signIn.title")} description={t("settings.signIn.intro")}>
        <SettingsSections current="sign-in" />
      </PageHeader>
      {settings.isError ? <Alert tone="danger">{t("settings.security.loadFailed")}</Alert> : null}
      {settings.isSuccess ? <FailedSignInLimits settings={settings.data} /> : null}
      <SessionLifetimesGroup />
    </div>
  );
}

const perMinuteBounds = {
  min: SIGN_IN_FAILURES_PER_MINUTE_MIN,
  max: SIGN_IN_FAILURES_PER_MINUTE_MAX,
};

/** The per-address limits on failed sign-ins, sent with the retention as it is. */
function FailedSignInLimits({ settings }: { readonly settings: SecuritySettings }) {
  const { t } = useTranslation();
  const changeSettings = useChangeSecuritySettings();
  const [perMinute, setPerMinute] = useState(() => String(settings.signInFailuresPerMinute));
  const [perHour, setPerHour] = useState(() => String(settings.signInFailuresPerHour));
  const [checked, setChecked] = useState(false);

  const perMinuteCheck = checkWholeNumber(perMinute, perMinuteBounds.min, perMinuteBounds.max);
  // The per-hour limit is at least the per-minute one, once that one reads as a number.
  const perHourMin = "value" in perMinuteCheck ? perMinuteCheck.value : perMinuteBounds.min;
  const perHourCheck = checkWholeNumber(perHour, perHourMin, SIGN_IN_FAILURES_PER_HOUR_MAX);

  const perMinuteError =
    checked && "problem" in perMinuteCheck
      ? t(`settings.signIn.limits.${perMinuteCheck.problem}`, perMinuteBounds)
      : undefined;
  const perHourError =
    checked && "problem" in perHourCheck
      ? perHourCheck.problem === "tooSmall" && perHourMin > perMinuteBounds.min
        ? t("settings.signIn.limits.belowPerMinute", { min: perHourMin })
        : t(`settings.signIn.limits.${perHourCheck.problem}`, {
            min: perMinuteBounds.min,
            max: SIGN_IN_FAILURES_PER_HOUR_MAX,
          })
      : undefined;

  function edit(setValue: (value: string) => void, value: string) {
    setValue(value);
    changeSettings.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!("value" in perMinuteCheck) || !("value" in perHourCheck)) return;
    changeSettings.mutate(
      {
        auditRetentionDays: settings.auditRetentionDays,
        signInFailuresPerMinute: perMinuteCheck.value,
        signInFailuresPerHour: perHourCheck.value,
      },
      {
        onSuccess: (saved) => {
          setPerMinute(String(saved.signInFailuresPerMinute));
          setPerHour(String(saved.signInFailuresPerHour));
          setChecked(false);
        },
      },
    );
  }

  const saveError = securitySaveError(changeSettings.error, t);

  return (
    <SettingsGroup
      title={t("settings.signIn.limits.title")}
      description={t("settings.signIn.limits.description")}
    >
      <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Input
          label={t("settings.signIn.limits.perMinute.label")}
          inputMode="numeric"
          autoComplete="off"
          value={perMinute}
          onChange={(event) => {
            edit(setPerMinute, event.target.value);
          }}
          hint={t("settings.signIn.limits.perMinute.hint", perMinuteBounds)}
          error={perMinuteError}
        />
        <Input
          label={t("settings.signIn.limits.perHour.label")}
          inputMode="numeric"
          autoComplete="off"
          value={perHour}
          onChange={(event) => {
            edit(setPerHour, event.target.value);
          }}
          hint={t("settings.signIn.limits.perHour.hint", { max: SIGN_IN_FAILURES_PER_HOUR_MAX })}
          error={perHourError}
        />
        {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
        {changeSettings.isSuccess ? (
          <Alert tone="success">{t("settings.signIn.limits.saved")}</Alert>
        ) : null}
        <div>
          <Button type="submit" disabled={changeSettings.isPending}>
            {t("settings.security.save")}
          </Button>
        </div>
      </form>
    </SettingsGroup>
  );
}
