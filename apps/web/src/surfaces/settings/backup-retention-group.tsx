import {
  KEPT_BACKUPS_MAX,
  KEPT_BACKUPS_MIN,
  problemTypes,
  type BackupRetention,
} from "@nothomealone/contracts";
import { Field, FieldGroup, FieldRow, Input, useToast } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBackupRetention, useChangeBackupRetention } from "../../api/backups.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";
import { checkWholeNumber } from "./security-settings-form.ts";

const bounds = { min: KEPT_BACKUPS_MIN, max: KEPT_BACKUPS_MAX };

/** Settings › Backups › Backups to keep, loaded on its own. */
export function BackupRetentionGroup() {
  const { t } = useTranslation();
  const retention = useBackupRetention();
  return retention.isSuccess ? (
    <BackupRetentionForm retention={retention.data} />
  ) : (
    <SettingsLoadState
      title={t("settings.backups.retention.title")}
      description={t("settings.backups.retention.description", bounds)}
      query={retention}
      loadFailed={t("settings.backups.retention.loadFailed")}
      rows={2}
    />
  );
}

type RetentionField = keyof BackupRetention;

/** The counts as their inputs hold them. */
type RetentionTexts = Readonly<Record<RetentionField, string>>;

function textsOf(retention: BackupRetention): RetentionTexts {
  return {
    dailyAndManual: String(retention.dailyAndManual),
    preUpdate: String(retention.preUpdate),
    preRestore: String(retention.preRestore),
    archives: String(retention.archives),
  };
}

function checkCount(text: string) {
  return checkWholeNumber(text, bounds.min, bounds.max);
}

/** The typed counts, or undefined while a field refuses its own. */
function retentionOf(texts: RetentionTexts): BackupRetention | undefined {
  const dailyAndManual = checkCount(texts.dailyAndManual);
  const preUpdate = checkCount(texts.preUpdate);
  const preRestore = checkCount(texts.preRestore);
  const archives = checkCount(texts.archives);
  if (
    !("value" in dailyAndManual) ||
    !("value" in preUpdate) ||
    !("value" in preRestore) ||
    !("value" in archives)
  ) {
    return undefined;
  }
  return {
    dailyAndManual: dailyAndManual.value,
    preUpdate: preUpdate.value,
    preRestore: preRestore.value,
    archives: archives.value,
  };
}

function saveErrorOf(error: Error | null, t: TFunction): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.backups.retention.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.backups.retention.confirmNeeded");
    case problemTypes.validationFailed:
      return t("settings.backups.retention.invalid");
    default:
      return t(commonErrorKey(error));
  }
}

/**
 * How many backups of each kind are kept. Saving needs a recent sign-in, which the confirm-sign-in
 * dialog asks for, as a lower number deletes backups.
 */
function BackupRetentionForm({ retention }: { readonly retention: BackupRetention }) {
  const { t } = useTranslation();
  const toast = useToast();
  const changeRetention = useChangeBackupRetention();
  const [texts, setTexts] = useState(() => textsOf(retention));
  const [checked, setChecked] = useState(false);

  function submit() {
    setChecked(true);
    const toSave = retentionOf(texts);
    if (toSave === undefined) return;
    changeRetention.mutate(toSave, {
      onSuccess: (saved) => {
        setTexts(textsOf(saved));
        setChecked(false);
        toast.show({ tone: "success", title: t("settings.backups.retention.saved") });
      },
    });
  }

  function countField(field: RetentionField) {
    const check = checkCount(texts[field]);
    return (
      <Field
        label={t(`settings.backups.retention.${field}.label`)}
        hint={t(`settings.backups.retention.${field}.hint`)}
        error={
          checked && "problem" in check
            ? t(`settings.backups.retention.${check.problem}`, bounds)
            : undefined
        }
      >
        <Input
          className="w-field-xs max-w-full"
          inputMode="numeric"
          autoComplete="off"
          value={texts[field]}
          onChange={(event) => {
            setTexts((current) => ({ ...current, [field]: event.target.value }));
            // An edit clears the last save's error, so it never stands beside values not yet saved.
            changeRetention.reset();
          }}
        />
      </Field>
    );
  }

  return (
    <SettingsFormSection
      title={t("settings.backups.retention.title")}
      description={t("settings.backups.retention.description", bounds)}
      saving={changeRetention.isPending}
      error={saveErrorOf(changeRetention.error, t)}
      onSubmit={submit}
    >
      <FieldGroup legend={t("settings.backups.retention.onServer")}>
        {/* Side by side from 768px; stacked on a phone, where three labels wouldn't fit a row. */}
        <FieldRow className="max-md:flex-col max-md:gap-4 md:gap-4 md:*:flex-1">
          {countField("dailyAndManual")}
          {countField("preUpdate")}
          {countField("preRestore")}
        </FieldRow>
      </FieldGroup>
      <FieldGroup legend={t("settings.backups.retention.offServer")}>
        {countField("archives")}
      </FieldGroup>
    </SettingsFormSection>
  );
}
