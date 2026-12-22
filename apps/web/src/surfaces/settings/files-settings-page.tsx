import {
  FILE_SIZE_LIMIT_MAX_BYTES,
  FILE_SIZE_LIMIT_MIN_BYTES,
  FREE_SPACE_RESERVE_MAX_BYTES,
  FREE_SPACE_RESERVE_MIN_BYTES,
  problemTypes,
  shownMemberColour,
  type FileSettings,
  type Member,
  type StorageUse,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Card,
  DataTable,
  Field,
  FieldRow,
  Input,
  Section,
  useToast,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeFileSettings, useFileSettings, useStorageUse } from "../../api/file-settings.ts";
import { useMembers } from "../../api/members.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { memberName } from "../../shell/member-name.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { ClearChatHistorySection } from "./clear-chat-history-section.tsx";
import { FilesFolderSection } from "./files-folder-section.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";
import {
  formatBytesToRead,
  formatSize,
  parseSize,
  sizeInputValue,
  type SizeUnit,
} from "../../shell/units.ts";

/**
 * Settings › Files: an admin sets the largest file and the free space uploads must leave, chooses
 * the folder the files are kept in, sees how much each module's files take, per member, and clears
 * chat history to free space.
 */
export function FilesSettingsPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  return (
    <AdminGate>
      <FilesSettings surfaces={surfaces} />
    </AdminGate>
  );
}

function FilesSettings({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const settings = useFileSettings();
  return (
    <SettingsLayout current="files" intro={t("settings.files.intro")}>
      {settings.isSuccess ? (
        <FileSettingsForm settings={settings.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.files.group")}
          query={settings}
          loadFailed={t("settings.files.loadFailed")}
        />
      )}
      <FilesFolderSection />
      <StorageUseSection surfaces={surfaces} />
      <ClearChatHistorySection />
    </SettingsLayout>
  );
}

type ModuleStorageUse = StorageUse["modules"][number];
type MemberStorageUse = ModuleStorageUse["members"][number];

/** "Storage use": a table per module that keeps files, of the bytes and files each member added. */
function StorageUseSection({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const storageUse = useStorageUse();
  const members = useMembers();

  function nameOf(key: string): string {
    const surface = surfaces.find((candidate) => candidate.key === key);
    return surface === undefined ? key : t(surface.navLabelKey);
  }

  if (!storageUse.isSuccess) {
    return (
      <SettingsLoadState
        title={t("settings.files.storageUse.title")}
        description={t("settings.files.storageUse.intro")}
        query={storageUse}
        loadFailed={t("settings.files.storageUse.loadFailed")}
        rows={3}
      />
    );
  }

  const memberList = members.data?.members ?? [];
  return (
    <Section
      title={t("settings.files.storageUse.title")}
      description={t("settings.files.storageUse.intro")}
    >
      <Card padding="none">
        {storageUse.data.modules.map((module) => (
          <ModuleStorageTable
            key={module.key}
            name={nameOf(module.key)}
            module={module}
            members={memberList}
          />
        ))}
      </Card>
    </Section>
  );
}

function ModuleStorageTable({
  name,
  module,
  members,
}: {
  readonly name: string;
  readonly module: ModuleStorageUse;
  readonly members: readonly Member[];
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <section
      aria-label={name}
      className="flex min-w-0 flex-col gap-2 pt-4 not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border"
    >
      <h3 className="m-0 px-4 type-card-title text-foreground">{name}</h3>
      <DataTable<MemberStorageUse>
        caption={name}
        rowKey="memberId"
        empty={
          <p className="m-0 py-4 type-body-sm text-muted-foreground">
            {t("settings.files.storageUse.empty")}
          </p>
        }
        columns={[
          {
            key: "member",
            header: t("settings.files.storageUse.member"),
            wrap: true,
            render: (row) => {
              const member = members.find((candidate) => candidate.id === row.memberId);
              const label =
                member === undefined
                  ? t("settings.files.storageUse.unknownMember")
                  : memberName(member, t);
              return (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar
                    size="sm"
                    name={member?.displayName ?? label}
                    {...(member === undefined ? {} : { color: shownMemberColour(member) })}
                    {...(member === undefined || member.avatarUrl === null
                      ? {}
                      : { src: member.avatarUrl })}
                  />
                  <span>{label}</span>
                </span>
              );
            },
          },
          {
            key: "fileCount",
            header: t("settings.files.storageUse.files"),
            align: "right",
            render: (row) => new Intl.NumberFormat(language).format(row.fileCount),
          },
          {
            key: "bytes",
            header: t("settings.files.storageUse.size"),
            align: "right",
            render: (row) => formatBytesToRead(row.bytes, language),
          },
        ]}
        rows={[...module.members]}
      />
      {module.members.length === 0 ? null : (
        <p className="m-0 px-4 pb-4 type-body-sm text-muted-foreground">
          {t("settings.files.storageUse.total", {
            size: formatBytesToRead(module.totalBytes, language),
          })}
        </p>
      )}
    </section>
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
  const toast = useToast();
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

  // An edit clears the last save's error, so it never stands beside values not yet saved.
  function edit(setValue: (value: string) => void, value: string) {
    setValue(value);
    changeSettings.reset();
  }

  function submit() {
    setChecked(true);
    if (!("bytes" in sizeLimitCheck) || !("bytes" in reserveCheck)) return;
    changeSettings.mutate(
      { sizeLimitBytes: sizeLimitCheck.bytes, freeSpaceReserveBytes: reserveCheck.bytes },
      {
        onSuccess: (saved) => {
          setSizeLimit(sizeInputValue(saved.sizeLimitBytes, sizeLimitField.unit, language));
          setReserve(sizeInputValue(saved.freeSpaceReserveBytes, reserveField.unit, language));
          setChecked(false);
          toast.show({ tone: "success", title: t("settings.files.saved") });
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
    <SettingsFormSection
      title={t("settings.files.group")}
      saving={changeSettings.isPending}
      error={saveError}
      footnote={
        <span className="type-body-sm text-muted-foreground">
          {t("settings.files.freeSpaceNow", {
            size:
              freeSpaceBytes === null
                ? t("settings.files.freeSpaceUnknown")
                : formatSize(freeSpaceBytes, language),
          })}
        </span>
      }
      onSubmit={submit}
    >
      {/* Their hints are long: side by side, they'd squeeze the inputs to nothing on a phone. */}
      <FieldRow className="max-md:flex-col max-md:gap-4">
        <Field
          label={t("settings.files.sizeLimit.label")}
          hint={t("settings.files.sizeLimit.hint", boundsOf(sizeLimitField, language))}
          error={errorOf(sizeLimitCheck, sizeLimitField)}
        >
          <Input
            className="w-field-xs max-w-full"
            inputMode="numeric"
            autoComplete="off"
            value={sizeLimit}
            onChange={(event) => {
              edit(setSizeLimit, event.target.value);
            }}
            suffix={
              <span className="type-body-sm text-subtle-foreground">{sizeLimitField.unit}</span>
            }
          />
        </Field>
        <Field
          label={t("settings.files.reserve.label")}
          hint={t("settings.files.reserve.hint", boundsOf(reserveField, language))}
          error={errorOf(reserveCheck, reserveField)}
        >
          <Input
            className="w-field-xs max-w-full"
            inputMode="decimal"
            autoComplete="off"
            value={reserve}
            onChange={(event) => {
              edit(setReserve, event.target.value);
            }}
            suffix={
              <span className="type-body-sm text-subtle-foreground">{reserveField.unit}</span>
            }
          />
        </Field>
      </FieldRow>
      {reserveTooHigh ? (
        <Alert tone="warning">{t("settings.files.reserveAboveFreeSpace")}</Alert>
      ) : null}
    </SettingsFormSection>
  );
}
