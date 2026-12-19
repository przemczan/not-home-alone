import {
  SIGN_IN_FAILURES_PER_HOUR_MAX,
  SIGN_IN_FAILURES_PER_MINUTE_MAX,
  SIGN_IN_FAILURES_PER_MINUTE_MIN,
  type SecuritySettings,
  type SsoProviderKind,
} from "@nothomealone/contracts";
import { Field, FieldRow, Input, useToast } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeSecuritySettings, useSecuritySettings } from "../../api/security-settings.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { checkWholeNumber, securitySaveError } from "./security-settings-form.ts";
import { SessionLifetimesGroup } from "./session-lifetimes-group.tsx";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";
import { SsoProvidersGroup } from "./sso-providers-group.tsx";

interface SignInSettingsPageProps {
  /** The kind of provider whose add dialog the address opens, from `?add=`. */
  readonly adding?: SsoProviderKind | undefined;
}

/**
 * Settings › Sign-in: how members sign in, and how the server guards it. Each group saves on its
 * own: the SSO providers members may sign in with, the limits on failed sign-ins, then the session
 * lifetimes.
 */
export function SignInSettingsPage({ adding }: SignInSettingsPageProps) {
  return (
    <AdminGate>
      <SignInSettings adding={adding} />
    </AdminGate>
  );
}

function SignInSettings({ adding }: SignInSettingsPageProps) {
  const { t } = useTranslation();
  const settings = useSecuritySettings();
  return (
    <SettingsLayout current="sign-in" intro={t("settings.signIn.intro")}>
      <SsoProvidersGroup adding={adding} />
      {settings.isSuccess ? (
        <FailedSignInLimits settings={settings.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.signIn.limits.title")}
          description={t("settings.signIn.limits.description")}
          query={settings}
          loadFailed={t("settings.security.loadFailed")}
          rows={1}
        />
      )}
      <SessionLifetimesGroup />
    </SettingsLayout>
  );
}

const perMinuteBounds = {
  min: SIGN_IN_FAILURES_PER_MINUTE_MIN,
  max: SIGN_IN_FAILURES_PER_MINUTE_MAX,
};

/** The per-address limits on failed sign-ins, sent with the retention as it is. */
function FailedSignInLimits({ settings }: { readonly settings: SecuritySettings }) {
  const { t } = useTranslation();
  const toast = useToast();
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

  // An edit clears the last save's error, so it never stands beside values not yet saved.
  function edit(setValue: (value: string) => void, value: string) {
    setValue(value);
    changeSettings.reset();
  }

  function submit() {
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
          toast.show({ tone: "success", title: t("settings.signIn.limits.saved") });
        },
      },
    );
  }

  return (
    <SettingsFormSection
      title={t("settings.signIn.limits.title")}
      description={t("settings.signIn.limits.description")}
      saving={changeSettings.isPending}
      error={securitySaveError(changeSettings.error, t)}
      onSubmit={submit}
    >
      {/* Side by side from 768px; stacked on a phone, where the two labels wouldn't fit a row. */}
      <FieldRow className="max-md:flex-col max-md:gap-4">
        <Field
          label={t("settings.signIn.limits.perMinute.label")}
          hint={t("settings.signIn.limits.perMinute.hint", perMinuteBounds)}
          error={perMinuteError}
        >
          <Input
            className="w-field-xs max-w-full"
            inputMode="numeric"
            autoComplete="off"
            value={perMinute}
            onChange={(event) => {
              edit(setPerMinute, event.target.value);
            }}
          />
        </Field>
        <Field
          label={t("settings.signIn.limits.perHour.label")}
          hint={t("settings.signIn.limits.perHour.hint", { max: SIGN_IN_FAILURES_PER_HOUR_MAX })}
          error={perHourError}
        >
          <Input
            className="w-field-xs max-w-full"
            inputMode="numeric"
            autoComplete="off"
            value={perHour}
            onChange={(event) => {
              edit(setPerHour, event.target.value);
            }}
          />
        </Field>
      </FieldRow>
    </SettingsFormSection>
  );
}
