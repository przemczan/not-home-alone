import {
  FAMILY_NAME_MAX_LENGTH,
  familyNameSchema,
  problemTypes,
  type Family,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Input,
  PageHeader,
  PageLayout,
  Select,
} from "@nothomealone/design-system";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeFamilySettings, useFamilySettings } from "../../api/family-settings.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { timeZoneOptions } from "../../shell/time-zones.ts";
import { SettingsSections } from "./settings-sections.tsx";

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
    <PageLayout width="narrow">
      <PageHeader title={t("settings.family.title")} description={t("settings.family.intro")}>
        <SettingsSections current="family" />
      </PageHeader>
      {settings.isError ? <Alert tone="danger">{t("settings.family.loadFailed")}</Alert> : null}
      {settings.isSuccess ? <FamilySettingsForm settings={settings.data} /> : null}
    </PageLayout>
  );
}

function FamilySettingsForm({ settings }: { readonly settings: Family }) {
  const { t } = useTranslation();
  const changeSettings = useChangeFamilySettings();
  const [name, setName] = useState(settings.name ?? "");
  const [timeZone, setTimeZone] = useState(settings.timeZone);
  const [checked, setChecked] = useState(false);

  const nameValid = familyNameSchema.safeParse(name).success;

  // An edit clears the last save's outcome, so "Saved" never stands beside values not yet saved.
  function edit<Value>(setValue: (value: Value) => void, value: Value) {
    setValue(value);
    changeSettings.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!nameValid) return;
    changeSettings.mutate(
      { name: name.trim(), timeZone },
      {
        onSuccess: (saved) => {
          setName(saved.name ?? "");
          setTimeZone(saved.timeZone);
          setChecked(false);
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
    <Card>
      <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Input
          label={t("settings.family.name.label")}
          autoComplete="off"
          value={name}
          onChange={(event) => {
            edit(setName, event.target.value);
          }}
          hint={t("settings.family.name.hint", { max: FAMILY_NAME_MAX_LENGTH })}
          error={
            checked && !nameValid
              ? t("settings.family.name.tooLong", { max: FAMILY_NAME_MAX_LENGTH })
              : undefined
          }
        />
        <Select
          label={t("settings.family.timeZone.label")}
          hint={t("settings.family.timeZone.hint")}
          value={timeZone}
          options={timeZoneOptions(timeZone)}
          onChange={(value) => {
            edit(setTimeZone, value);
          }}
        />
        {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
        {changeSettings.isSuccess ? (
          <Alert tone="success">{t("settings.family.saved")}</Alert>
        ) : null}
        <div>
          <Button type="submit" disabled={changeSettings.isPending}>
            {t("settings.family.save")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
