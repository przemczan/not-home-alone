import {
  FAMILY_NAME_MAX_LENGTH,
  familyNameSchema,
  problemTypes,
  type Family,
} from "@nothomealone/contracts";
import { Field, Input, Select, useToast } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeFamilySettings, useFamilySettings } from "../../api/family-settings.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { timeZoneOptions } from "../../shell/time-zones.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/**
 * Settings › Family: an admin names the family (product decision 0016) and sets its time zone
 * (accounts decision 0021).
 */
export function FamilySettingsPage() {
  return (
    <AdminGate>
      <FamilySettings />
    </AdminGate>
  );
}

function FamilySettings() {
  const { t } = useTranslation();
  const settings = useFamilySettings();
  return (
    <SettingsLayout current="family" intro={t("settings.family.intro")}>
      {settings.isSuccess ? (
        <FamilySettingsForm settings={settings.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.family.group")}
          query={settings}
          loadFailed={t("settings.family.loadFailed")}
        />
      )}
    </SettingsLayout>
  );
}

function FamilySettingsForm({ settings }: { readonly settings: Family }) {
  const { t } = useTranslation();
  const toast = useToast();
  const changeSettings = useChangeFamilySettings();
  const [name, setName] = useState(settings.name ?? "");
  const [timeZone, setTimeZone] = useState(settings.timeZone);
  const [checked, setChecked] = useState(false);

  const nameValid = familyNameSchema.safeParse(name).success;

  // An edit clears the last save's error, so it never stands beside values not yet saved.
  function edit<Value>(setValue: (value: Value) => void, value: Value) {
    setValue(value);
    changeSettings.reset();
  }

  function submit() {
    setChecked(true);
    if (!nameValid) return;
    changeSettings.mutate(
      { name: name.trim(), timeZone },
      {
        onSuccess: (saved) => {
          setName(saved.name ?? "");
          setTimeZone(saved.timeZone);
          setChecked(false);
          toast.show({ tone: "success", title: t("settings.family.saved") });
        },
      },
    );
  }

  const error = changeSettings.error;
  const errorType = problemTypeOf(error);
  const saveError =
    error === null
      ? undefined
      : errorType === problemTypes.forbidden
        ? t("settings.family.forbidden")
        : errorType === problemTypes.recentSignInRequired
          ? t("settings.family.confirmNeeded")
          : errorType === problemTypes.validationFailed
            ? t("settings.family.invalid")
            : t(commonErrorKey(error));

  return (
    <SettingsFormSection
      title={t("settings.family.group")}
      saving={changeSettings.isPending}
      error={saveError}
      onSubmit={submit}
    >
      <Field
        label={t("settings.family.name.label")}
        optional={t("settings.optional")}
        hint={t("settings.family.name.hint", { max: FAMILY_NAME_MAX_LENGTH })}
        error={
          checked && !nameValid
            ? t("settings.family.name.tooLong", { max: FAMILY_NAME_MAX_LENGTH })
            : undefined
        }
      >
        <Input
          autoComplete="off"
          value={name}
          onChange={(event) => {
            edit(setName, event.target.value);
          }}
        />
      </Field>
      <Field label={t("settings.family.timeZone.label")} hint={t("settings.family.timeZone.hint")}>
        <Select
          className="w-field-lg max-w-full"
          value={timeZone}
          options={timeZoneOptions(timeZone)}
          onChange={(value) => {
            edit(setTimeZone, value);
          }}
        />
      </Field>
    </SettingsFormSection>
  );
}
