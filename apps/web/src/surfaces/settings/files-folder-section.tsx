import {
  filesFolderRefusals,
  problemTypes,
  type FilesFolder,
  type FilesFolderProblem,
  type FilesFolderRefusal,
  type InstallMethod,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  CopyField,
  DescriptionList,
  FolderPathInput,
  useToast,
  type CopyFieldMessages,
  type FolderPathInputMessages,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import {
  listFolderSuggestions,
  useChangeFilesFolder,
  useFilesFolder,
  useMoveToDataFolder,
} from "../../api/files-folder.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { formatSize } from "../../shell/units.ts";
import { composeUp } from "./update-commands.ts";
import {
  CONTAINER_FILES_FOLDER,
  filesFolderCommand,
  filesFolderOwnerCommand,
  filesFolderVolume,
} from "./files-folder-commands.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/**
 * Settings › Files › Files folder (docs/architecture/decisions/0008-file-storage.md): where the
 * files and their snapshots are kept, the folder the next start moves them to, what the server
 * needs to write it, and why the last start couldn't.
 */
export function FilesFolderSection() {
  const { t } = useTranslation();
  const filesFolder = useFilesFolder();
  if (!filesFolder.isSuccess) {
    return (
      <SettingsLoadState
        title={t("settings.files.folder.title")}
        description={t("settings.files.folder.intro")}
        query={filesFolder}
        loadFailed={t("settings.files.folder.loadFailed")}
      />
    );
  }
  return <FilesFolderForm filesFolder={filesFolder.data} />;
}

/** The refusals the server gave for the folder, the known ones only. */
function refusalsOf(error: Error | null): readonly FilesFolderRefusal[] {
  if (!(error instanceof ApiProblem) || error.problem.type !== problemTypes.filesFolderRefused) {
    return [];
  }
  const known: readonly string[] = filesFolderRefusals;
  return (error.problem.reasons ?? []).filter((reason): reason is FilesFolderRefusal =>
    known.includes(reason),
  );
}

/** The folder as sent: without the `/` a completed folder ends in, but `/` itself as it is. */
function folderToSend(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, "") || "/" : trimmed;
}

function FilesFolderForm({ filesFolder }: { readonly filesFolder: FilesFolder }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const changeFolder = useChangeFilesFolder();
  const moveToDataFolder = useMoveToDataFolder();
  const [folder, setFolder] = useState("");
  const [checked, setChecked] = useState(false);
  const { inUse, isDataFolder, wanted, accessNeeded, problem, freeSpaceBytes, installMethod } =
    filesFolder;

  const suggestionMessages: FolderPathInputMessages = {
    loading: t("settings.files.folder.suggestions.loading"),
    empty: t("settings.files.folder.suggestions.empty"),
    truncated: t("settings.files.folder.suggestions.truncated"),
  };

  // An edit clears the last save's error, so it never stands beside a folder not yet saved.
  function edit(value: string) {
    setFolder(value);
    changeFolder.reset();
  }

  function submit() {
    setChecked(true);
    moveToDataFolder.reset();
    const sent = folderToSend(folder);
    if (sent === "") return;
    changeFolder.mutate(sent, {
      onSuccess: () => {
        setFolder("");
        setChecked(false);
        toast.show({ tone: "success", title: t("settings.files.folder.saved") });
      },
    });
  }

  function chooseDataFolder() {
    changeFolder.reset();
    setChecked(false);
    moveToDataFolder.mutate(undefined, {
      onSuccess: (saved) => {
        toast.show({
          tone: "success",
          title:
            saved.isDataFolder && saved.wanted === null
              ? t("settings.files.folder.moveCancelled")
              : t("settings.files.folder.dataFolderChosen"),
        });
      },
    });
  }

  const refusals = refusalsOf(changeFolder.error);
  const refused = problemTypeOf(changeFolder.error) === problemTypes.filesFolderRefused;
  const fieldError =
    checked && folderToSend(folder) === ""
      ? t("settings.files.folder.required")
      : refused
        ? refusals.length === 0
          ? t("settings.files.folder.refused.other")
          : refusals.map((reason) => t(`settings.files.folder.refused.${reason}`)).join(" ")
        : undefined;
  const error = refused ? null : (changeFolder.error ?? moveToDataFolder.error);

  return (
    <SettingsFormSection
      title={t("settings.files.folder.title")}
      description={t("settings.files.folder.intro")}
      saving={changeFolder.isPending}
      busy={moveToDataFolder.isPending}
      error={error === null ? undefined : saveErrorOf(error, t)}
      actions={
        isDataFolder && wanted === null ? null : (
          <Button
            type="button"
            variant="secondary"
            loading={moveToDataFolder.isPending}
            disabled={changeFolder.isPending}
            onClick={chooseDataFolder}
          >
            {t("settings.files.folder.useDataFolder")}
          </Button>
        )
      }
      onSubmit={submit}
    >
      <DescriptionList
        items={[
          {
            label: t("settings.files.folder.inUse"),
            value: isDataFolder ? (
              <span className="flex min-w-0 flex-col gap-1">
                <span>{t("settings.files.folder.dataFolder")}</span>
                <span className="type-mono break-words text-muted-foreground">{inUse}</span>
              </span>
            ) : (
              inUse
            ),
            mono: !isDataFolder,
          },
          {
            label: t("settings.files.folder.freeSpace"),
            value:
              freeSpaceBytes === null
                ? t("settings.files.folder.freeSpaceUnknown")
                : formatSize(freeSpaceBytes, i18n.language),
          },
          ...(wanted === null
            ? []
            : [
                {
                  label: t("settings.files.folder.pending"),
                  value: (
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="type-mono break-words">{wanted}</span>
                      <span className="type-body-sm text-muted-foreground">
                        {t("settings.files.folder.appliesAtNextStart")}
                      </span>
                    </span>
                  ),
                },
              ]),
        ]}
      />
      {problem === null ? null : <ProblemAlert problem={problem} />}
      {accessNeeded && wanted !== null ? (
        <FolderAccess folder={wanted} installMethod={installMethod} />
      ) : null}
      <FolderPathInput
        label={t("settings.files.folder.label")}
        hint={
          installMethod === "container"
            ? t("settings.files.folder.hintContainer")
            : t("settings.files.folder.hint")
        }
        error={fieldError}
        {...(installMethod === "container" ? { placeholder: CONTAINER_FILES_FOLDER } : {})}
        value={folder}
        onChange={edit}
        fetchSuggestions={listFolderSuggestions}
        messages={suggestionMessages}
      />
    </SettingsFormSection>
  );
}

function saveErrorOf(error: Error, t: TFunction): string {
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.files.folder.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.files.folder.confirmNeeded");
    case problemTypes.validationFailed:
      return t("settings.files.folder.refused.other");
    default:
      return t(commonErrorKey(error));
  }
}

function ProblemAlert({ problem }: { readonly problem: FilesFolderProblem }) {
  const { t } = useTranslation();
  return (
    <Alert tone="danger" title={t("settings.files.folder.problem.title")}>
      {t(`settings.files.folder.problem.${problem}`)}
    </Alert>
  );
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

/**
 * How to let the server write the folder: the `files-folder` command on a script install, or a
 * Compose mount owned by the container's user, then a restart, in a container.
 */
function FolderAccess({
  folder,
  installMethod,
}: {
  readonly folder: string;
  readonly installMethod: InstallMethod;
}) {
  const { t } = useTranslation();
  const messages = useCommandMessages();
  return (
    <Alert tone="warning" title={t("settings.files.folder.access.title")}>
      {installMethod === "container" ? (
        <span className="flex min-w-0 flex-col gap-3">
          <span>{t("settings.files.folder.access.container")}</span>
          <CopyField
            label={t("settings.files.folder.access.volume")}
            value={filesFolderVolume(folder)}
            messages={messages}
          />
          <span>{t("settings.files.folder.access.owner")}</span>
          <CopyField
            label={t("settings.files.folder.access.ownerCommand")}
            value={filesFolderOwnerCommand}
            messages={messages}
          />
          <span>{t("settings.files.folder.access.restart")}</span>
          <CopyField
            label={t("settings.files.folder.access.upCommand")}
            value={composeUp}
            messages={messages}
          />
          {folder === CONTAINER_FILES_FOLDER ? null : (
            <span>{t("settings.files.folder.access.chooseFiles")}</span>
          )}
        </span>
      ) : (
        <span className="flex min-w-0 flex-col gap-3">
          <span>{t("settings.files.folder.access.script")}</span>
          <CopyField
            label={t("settings.files.folder.access.scriptCommand")}
            value={filesFolderCommand(folder)}
            messages={messages}
          />
        </span>
      )}
    </Alert>
  );
}
