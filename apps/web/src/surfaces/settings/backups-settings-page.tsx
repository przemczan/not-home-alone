import {
  problemTypes,
  type ArchiveOutcome,
  type BackupFailedContext,
  type BackupStatus,
  type InstallMethod,
  type Snapshot,
  type SnapshotKind,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyField,
  DescriptionList,
  Section,
  useToast,
  type CopyFieldMessages,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useBackups, useTakeBackup } from "../../api/backups.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { formatSize } from "../../shell/units.ts";
import { backupTargetCommand, restoreCommand } from "./backup-commands.ts";
import { BackupRetentionGroup } from "./backup-retention-group.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/**
 * Settings › Backups (docs/installation/decisions/0015-backups-screen.md): whether backups work,
 * Back up now, and how many are kept. The target is set by the `backup-target` command and restore
 * is a server command, so the screen hands over both as commands to copy and changes neither.
 */
export function BackupsSettingsPage() {
  return (
    <AdminGate>
      <BackupsSettings />
    </AdminGate>
  );
}

function BackupsSettings() {
  const { t } = useTranslation();
  const backups = useBackups();
  return (
    <SettingsLayout current="backups" intro={t("settings.backups.intro")}>
      {backups.isSuccess ? (
        <Backups status={backups.data} />
      ) : (
        <SettingsLoadState
          title={t("settings.backups.onServer.title")}
          query={backups}
          loadFailed={t("settings.backups.loadFailed")}
          rows={3}
        />
      )}
    </SettingsLayout>
  );
}

function Backups({ status }: { readonly status: BackupStatus }) {
  return (
    <>
      {status.failing === null ? null : <FailingAlert failing={status.failing} />}
      <OnTheServer status={status} />
      <OffTheServer status={status} />
      <BackupRetentionGroup />
      <DataVolume dataVolume={status.dataVolume} />
    </>
  );
}

/** The translation key of each `backup-failed` context, under `settings.backups.failing`. */
const failingKeys = {
  "target-missing": "targetMissing",
  "not-mounted": "notMounted",
  "not-writable": "notWritable",
  "out-of-space": "outOfSpace",
  "snapshot-failed": "snapshotFailed",
} as const satisfies Record<BackupFailedContext, string>;

function FailingAlert({ failing }: { readonly failing: NonNullable<BackupStatus["failing"]> }) {
  const { t, i18n } = useTranslation();
  // The day is the family's local day: formatted as a date alone, never shifted by a time zone.
  const day = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${failing.day}T00:00:00Z`),
  );
  return (
    <Alert tone="danger" title={t("settings.backups.failing.title", { day })}>
      {t(`settings.backups.failing.${failingKeys[failing.context]}`)}
    </Alert>
  );
}

const kindKeys = {
  daily: "daily",
  manual: "manual",
  "pre-update": "preUpdate",
  "pre-restore": "preRestore",
} as const satisfies Record<SnapshotKind, string>;

const outcomeTones = {
  ok: "success",
  failed: "danger",
  skipped: "warning",
} as const satisfies Record<ArchiveOutcome, string>;

function OutcomeBadge({ outcome }: { readonly outcome: ArchiveOutcome }) {
  const { t } = useTranslation();
  return <Badge tone={outcomeTones[outcome]}>{t(`settings.backups.outcome.${outcome}`)}</Badge>;
}

/** The words of the CopyFields holding commands, in the page's language. */
function useCommandMessages(): CopyFieldMessages {
  const { t } = useTranslation();
  return {
    copy: () => t("settings.backups.copyCommand"),
    copied: t("settings.backups.copied"),
    failed: () => t("settings.backups.copyFailed"),
  };
}

function OnTheServer({ status }: { readonly status: BackupStatus }) {
  const { t, i18n } = useTranslation();
  const formatMoment = useFormatMoment();
  const { lastSnapshot, nextRunAt } = status;
  const takeBackup = useTakeBackup();
  const toast = useToast();
  return (
    <Section
      title={t("settings.backups.onServer.title")}
      actions={
        <Button
          variant="secondary"
          disabled={takeBackup.isPending}
          onClick={() => {
            takeBackup.mutate(undefined, {
              onSuccess: () => {
                toast.show({ tone: "success", title: t("settings.backups.backUpNow.done") });
              },
            });
          }}
        >
          {takeBackup.isPending
            ? t("settings.backups.backUpNow.running")
            : t("settings.backups.backUpNow.button")}
        </Button>
      }
    >
      <Card>
        <div className="flex min-w-0 flex-col gap-4">
          <DescriptionList
            items={[
              {
                label: t("settings.backups.onServer.lastSnapshot"),
                value:
                  lastSnapshot === null ? (
                    t("settings.backups.none")
                  ) : (
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span>
                          {lastSnapshot.bytes === null
                            ? formatMoment(lastSnapshot.at)
                            : t("settings.backups.momentAndSize", {
                                moment: formatMoment(lastSnapshot.at),
                                size: formatSize(lastSnapshot.bytes, i18n.language),
                              })}
                        </span>
                        <OutcomeBadge outcome={lastSnapshot.outcome} />
                      </span>
                      {lastSnapshot.reason === null ? null : (
                        <span className="type-body-sm break-words text-muted-foreground">
                          {lastSnapshot.reason}
                        </span>
                      )}
                    </span>
                  ),
              },
              {
                label: t("settings.backups.onServer.nextRun"),
                value:
                  nextRunAt === null
                    ? t("settings.backups.onServer.notScheduled")
                    : formatMoment(nextRunAt),
              },
            ]}
          />
          <KeptSnapshots snapshots={status.snapshots} installMethod={status.installMethod} />
          <BackUpNowError error={takeBackup.error} />
        </div>
      </Card>
    </Section>
  );
}

function KeptSnapshots({
  snapshots,
  installMethod,
}: {
  readonly snapshots: readonly Snapshot[];
  readonly installMethod: InstallMethod;
}) {
  const { t, i18n } = useTranslation();
  const formatMoment = useFormatMoment();
  const messages = useCommandMessages();
  return (
    <section
      aria-labelledby="kept-snapshots-heading"
      className="flex min-w-0 flex-col gap-3 border-t border-solid border-border pt-4"
    >
      <h3 id="kept-snapshots-heading" className="m-0 type-label text-foreground">
        {t("settings.backups.onServer.kept")}
      </h3>
      {snapshots.length === 0 ? (
        <p className="m-0 type-body-sm text-muted-foreground">
          {t("settings.backups.onServer.noneKept")}
        </p>
      ) : (
        <>
          <p className="m-0 type-body-sm text-muted-foreground">
            {t("settings.backups.onServer.restoreHint")}
          </p>
          <ul className="m-0 flex min-w-0 list-none flex-col gap-4 p-0">
            {snapshots.map((snapshot) => (
              <li key={snapshot.name} className="flex min-w-0 flex-col gap-2">
                <span className="flex flex-wrap items-center gap-2 type-body">
                  <Badge>{t(`settings.backups.kind.${kindKeys[snapshot.kind]}`)}</Badge>
                  {t("settings.backups.momentAndSize", {
                    moment: formatMoment(snapshot.takenAt),
                    size: formatSize(snapshot.bytes, i18n.language),
                  })}
                </span>
                <CopyField
                  label={t("settings.backups.onServer.restoreCommand")}
                  value={restoreCommand(installMethod, snapshot.path)}
                  messages={messages}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function BackUpNowError({ error }: { readonly error: Error | null }) {
  const { t } = useTranslation();
  if (error === null) return null;
  const errorType = problemTypeOf(error);
  if (errorType === problemTypes.backupBusy) {
    return <Alert tone="warning">{t("settings.backups.backUpNow.busy")}</Alert>;
  }
  return (
    <Alert tone="danger">
      {errorType === problemTypes.backupFailed
        ? t("settings.backups.backUpNow.failed")
        : t(commonErrorKey(error))}
    </Alert>
  );
}

/** The translation key of each target problem an archive's reason may be, under `settings.backups.archiveReason`. */
const archiveReasonKeys: Readonly<Record<string, string>> = {
  "target-missing": "targetMissing",
  "not-mounted": "notMounted",
  "not-writable": "notWritable",
  "out-of-space": "outOfSpace",
};

function OffTheServer({ status }: { readonly status: BackupStatus }) {
  const { t, i18n } = useTranslation();
  const formatMoment = useFormatMoment();
  const { target, lastArchive } = status;
  const reasonKey = lastArchive?.reason == null ? undefined : archiveReasonKeys[lastArchive.reason];
  return (
    <Section title={t("settings.backups.offServer.title")}>
      <Card>
        <div className="flex min-w-0 flex-col gap-4">
          <DescriptionList
            items={[
              {
                label: t("settings.backups.offServer.folder"),
                value: target === null ? t("settings.backups.offServer.notSet") : target.folder,
                mono: target !== null,
              },
              ...(target === null
                ? []
                : [
                    {
                      label: t("settings.backups.offServer.freeSpace"),
                      value:
                        target.freeBytes === null
                          ? t("settings.backups.unknown")
                          : formatSize(target.freeBytes, i18n.language),
                    },
                  ]),
              {
                label: t("settings.backups.offServer.lastCopy"),
                value:
                  lastArchive === null ? (
                    t("settings.backups.none")
                  ) : (
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span>{formatMoment(lastArchive.at)}</span>
                        <OutcomeBadge outcome={lastArchive.outcome} />
                      </span>
                      {lastArchive.reason === null ? null : (
                        <span className="type-body-sm break-words text-muted-foreground">
                          {reasonKey === undefined
                            ? lastArchive.reason
                            : t(`settings.backups.archiveReason.${reasonKey}`)}
                        </span>
                      )}
                    </span>
                  ),
              },
            ]}
          />
          {target === null ? <SetTarget installMethod={status.installMethod} /> : null}
        </div>
      </Card>
    </Section>
  );
}

function SetTarget({ installMethod }: { readonly installMethod: InstallMethod }) {
  const { t } = useTranslation();
  const messages = useCommandMessages();
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-solid border-border pt-4">
      <p className="m-0 type-body-sm text-muted-foreground">
        {installMethod === "container"
          ? t("settings.backups.offServer.setInContainer")
          : t("settings.backups.offServer.setWithScript")}
      </p>
      <CopyField
        label={t("settings.backups.offServer.setCommand")}
        value={backupTargetCommand(installMethod)}
        messages={messages}
      />
    </div>
  );
}

function DataVolume({ dataVolume }: { readonly dataVolume: BackupStatus["dataVolume"] }) {
  const { t, i18n } = useTranslation();
  const { freeBytes, reserveBytes } = dataVolume;
  const belowReserve = freeBytes !== null && freeBytes < reserveBytes;
  return (
    <Section title={t("settings.backups.dataVolume.title")}>
      <Card>
        <div className="flex min-w-0 flex-col gap-4">
          <DescriptionList
            items={[
              {
                label: t("settings.backups.dataVolume.free"),
                value:
                  freeBytes === null
                    ? t("settings.backups.unknown")
                    : formatSize(freeBytes, i18n.language),
              },
              {
                label: t("settings.backups.dataVolume.reserve"),
                value: formatSize(reserveBytes, i18n.language),
              },
            ]}
          />
          {belowReserve ? (
            <Alert tone="warning">{t("settings.backups.dataVolume.belowReserve")}</Alert>
          ) : null}
        </div>
      </Card>
    </Section>
  );
}
