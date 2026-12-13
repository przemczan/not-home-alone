import {
  FILE_SIZE_LIMIT_MAX_BYTES,
  FILE_SIZE_LIMIT_MIN_BYTES,
  FREE_SPACE_RESERVE_MAX_BYTES,
  FREE_SPACE_RESERVE_MIN_BYTES,
  problemTypes,
  type FileSettings,
} from "@nothomealone/contracts";
import { Alert, Button, Card, Input, PageHeader } from "@nothomealone/design-system";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeFileSettings, useFileSettings } from "../../api/file-settings.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { NotAvailable } from "../../shell/module-gate.tsx";
import { SettingsSections } from "./settings-sections.tsx";
import { formatSize, parseSize, sizeInputValue, type SizeUnit } from "../../shell/units.ts";

/** Settings › Files: an admin sets the largest file and the free space uploads must leave. */
export function FilesSettingsPage() {
  const session = useSession();
  const isAdmin = session.data?.signedIn === true && session.data.member.isAdmin;
  return isAdmin ? <FilesSettings /> : <NotAvailable />;
}

function FilesSettings() {
  const { t } = useTranslation();
  const settings = useFileSettings();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("settings.files.title")} description={t("settings.files.intro")}>
        <SettingsSections current="files" />
      </PageHeader>
      {settings.isError ? <Alert tone="danger">{t("settings.files.loadFailed")}</Alert> : null}
      {settings.isSuccess ? <FileSettingsForm settings={settings.data} /> : null}
    </div>
  );
}

interface SizeField {
  /** The field's translation keys, under `settings.files`. */
  readonly key: "sizeLimit" | "reserve";
  readonly unit: SizeUnit;
  readonly minBytes: number;
  readonly maxBytes: number;
  /** The unit the bounds are written in; left out, GB from 1 GB up and MB below. */
  readonly boundsUnit?: SizeUnit;
}

const sizeLimitField: SizeField = {
  key: "sizeLimit",
  unit: "MB",
  minBytes: FILE_SIZE_LIMIT_MIN_BYTES,
  maxBytes: FILE_SIZE_LIMIT_MAX_BYTES,
};

const reserveField: SizeField = {
  key: "reserve",
  unit: "GB",
  minBytes: FREE_SPACE_RESERVE_MIN_BYTES,
  maxBytes: FREE_SPACE_RESERVE_MAX_BYTES,
  // "0.5 GB" rather than "512 MB", in the unit the field is typed in.
  boundsUnit: "GB",
};

/** The field's bounds, written to read, such as "1 MB" and "10 GB". */
function boundsOf(
  field: SizeField,
  language: string,
): { readonly min: string; readonly max: string } {
  return {
    min: formatSize(field.minBytes, language, field.boundsUnit),
    max: formatSize(field.maxBytes, language, field.boundsUnit),
  };
}

type SizeProblem = "notANumber" | "tooSmall" | "tooLarge";

/** The typed size in bytes, or why the field refuses it. */
function checkSize(
  text: string,
  field: SizeField,
): { readonly bytes: number } | { readonly problem: SizeProblem } {
  const bytes = parseSize(text, field.unit);
  if (bytes === undefined) return { problem: "notANumber" };
  if (bytes < field.minBytes) return { problem: "tooSmall" };
  if (bytes > field.maxBytes) return { problem: "tooLarge" };
  return { bytes };
}

function FileSettingsForm({ settings }: { readonly settings: FileSettings }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const changeSettings = useChangeFileSettings();
  const [sizeLimit, setSizeLimit] = useState(() =>
    sizeInputValue(settings.sizeLimitBytes, sizeLimitField.unit, language),
  );
  const [reserve, setReserve] = useState(() =>
    sizeInputValue(settings.freeSpaceReserveBytes, reserveField.unit, language),
  );
  const [checked, setChecked] = useState(false);

  const sizeLimitCheck = checkSize(sizeLimit, sizeLimitField);
  const reserveCheck = checkSize(reserve, reserveField);

  function errorOf(check: ReturnType<typeof checkSize>, field: SizeField): string | undefined {
    if (!checked || !("problem" in check)) return undefined;
    return t(`settings.files.${field.key}.${check.problem}`, boundsOf(field, language));
  }

  // An edit clears the last save's outcome, so "Saved" never stands beside values not yet saved.
  function edit(setValue: (value: string) => void, value: string) {
    setValue(value);
    changeSettings.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!("bytes" in sizeLimitCheck) || !("bytes" in reserveCheck)) return;
    changeSettings.mutate(
      { sizeLimitBytes: sizeLimitCheck.bytes, freeSpaceReserveBytes: reserveCheck.bytes },
      {
        onSuccess: (saved) => {
          setSizeLimit(sizeInputValue(saved.sizeLimitBytes, sizeLimitField.unit, language));
          setReserve(sizeInputValue(saved.freeSpaceReserveBytes, reserveField.unit, language));
          setChecked(false);
        },
      },
    );
  }

  // The reserve as typed when it reads as a size, so the warning follows the input.
  const reserveBytes =
    "bytes" in reserveCheck
      ? reserveCheck.bytes
      : (parseSize(reserve, reserveField.unit) ?? settings.freeSpaceReserveBytes);
  const freeSpaceBytes = settings.freeSpaceBytes;
  const reserveTooHigh = freeSpaceBytes !== null && reserveBytes >= freeSpaceBytes;

  const error = changeSettings.error;
  const errorType = problemTypeOf(error);
  const saveError =
    error === null
      ? undefined
      : errorType === problemTypes.forbidden
        ? t("settings.files.forbidden")
        : errorType === problemTypes.recentSignInRequired
          ? t("settings.files.confirmNeeded")
          : errorType === problemTypes.validationFailed
            ? t("settings.files.invalid")
            : t(commonErrorKey(error));

  return (
    <Card>
      <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Input
          label={t("settings.files.sizeLimit.label")}
          inputMode="numeric"
          autoComplete="off"
          value={sizeLimit}
          onChange={(event) => {
            edit(setSizeLimit, event.target.value);
          }}
          suffix={<span className="type-body-sm text-fg-3">{sizeLimitField.unit}</span>}
          hint={t("settings.files.sizeLimit.hint", boundsOf(sizeLimitField, language))}
          error={errorOf(sizeLimitCheck, sizeLimitField)}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <Input
            label={t("settings.files.reserve.label")}
            inputMode="decimal"
            autoComplete="off"
            value={reserve}
            onChange={(event) => {
              edit(setReserve, event.target.value);
            }}
            suffix={<span className="type-body-sm text-fg-3">{reserveField.unit}</span>}
            hint={t("settings.files.reserve.hint", boundsOf(reserveField, language))}
            error={errorOf(reserveCheck, reserveField)}
          />
          <p className="m-0 type-body-sm text-fg-2">
            {t("settings.files.freeSpaceNow", {
              size:
                freeSpaceBytes === null
                  ? t("settings.files.freeSpaceUnknown")
                  : formatSize(freeSpaceBytes, language),
            })}
          </p>
        </div>
        {reserveTooHigh ? (
          <Alert tone="warning">{t("settings.files.reserveAboveFreeSpace")}</Alert>
        ) : null}
        {saveError === undefined ? null : <Alert tone="danger">{saveError}</Alert>}
        {changeSettings.isSuccess ? (
          <Alert tone="success">{t("settings.files.saved")}</Alert>
        ) : null}
        <div>
          <Button type="submit" disabled={changeSettings.isPending}>
            {t("settings.files.save")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
