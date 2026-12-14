import {
  problemTypes,
  type NoteVersionChecklistItem,
  type NoteVersionEntry,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  cn,
  Dialog,
  Icon,
  MarkdownView,
  useToast,
} from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNoteVersion, useRestoreNoteVersion } from "../../api/notes.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { useMemberName } from "./use-member-name.ts";

/**
 * One version of a note from its history, read-only: its title, its text and its checklist, ticked
 * items ticked. A member who may edit the note restores it, unless it is the current one.
 */
export function NoteVersionView({
  noteId,
  versionId,
  current,
  canRestore,
  onBack,
  onRestored,
}: {
  readonly noteId: string;
  readonly versionId: string;
  /** Whether it is the newest version, which the note is now. */
  readonly current: boolean;
  readonly canRestore: boolean;
  readonly onBack: () => void;
  /** Called once the version is restored, the note in the cache as the restore made it. */
  readonly onRestored: () => void;
}) {
  const { t } = useTranslation("notes");
  const version = useNoteVersion(noteId, versionId);
  const headingId = useId();
  const notFound = problemTypeOf(version.error) === problemTypes.notFound;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button variant="ghost" iconLeft={<Icon name="arrow-left" size={14} />} onClick={onBack}>
          {t("history.back")}
        </Button>
      </div>
      {version.isError ? (
        <Alert tone="danger">
          {t(notFound ? "history.notFound" : "history.versionLoadFailed")}
        </Alert>
      ) : null}
      {version.isSuccess ? (
        <article aria-labelledby={headingId} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <VersionLabel version={version.data} current={current} />
            <h3 id={headingId} className="m-0 type-section-title wrap-anywhere">
              {version.data.title === "" ? t("untitled") : version.data.title}
            </h3>
            <VersionSaved version={version.data} />
          </div>
          <MarkdownView value={version.data.text} />
          {version.data.checklistItems.length > 0 ? (
            <VersionChecklist items={version.data.checklistItems} />
          ) : null}
          {canRestore && !current ? (
            <RestoreVersion noteId={noteId} versionId={versionId} onRestored={onRestored} />
          ) : null}
        </article>
      ) : null}
    </div>
  );
}

/** "Version <n>", marked Current on the newest one. */
export function VersionLabel({
  version,
  current,
}: {
  readonly version: NoteVersionEntry;
  readonly current: boolean;
}) {
  const { t } = useTranslation("notes");
  return (
    <span className="flex flex-wrap items-center gap-2 type-label text-foreground">
      {t("history.version", { number: version.number })}
      {current ? (
        <Badge tone="accent" size="sm">
          {t("history.current")}
        </Badge>
      ) : null}
    </span>
  );
}

/** Which version a restore brought back, and who saved the version, when. */
export function VersionSaved({ version }: { readonly version: NoteVersionEntry }) {
  const { t } = useTranslation("notes");
  const nameOf = useMemberName();
  const formatMoment = useFormatMoment();
  const time = formatMoment(version.savedAt);
  return (
    <>
      {version.restoredFromNumber === null ? null : (
        <span className="type-body-sm text-muted-foreground">
          {t("history.restoredFrom", { number: version.restoredFromNumber })}
        </span>
      )}
      <span className="type-body-sm text-subtle-foreground">
        {nameOf === undefined ? time : t("note.savedBy", { name: nameOf(version.savedBy), time })}
      </span>
    </>
  );
}

/** The version's checklist, read-only, each item at its indent. */
function VersionChecklist({ items }: { readonly items: readonly NoteVersionChecklistItem[] }) {
  const { t } = useTranslation("notes");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h4 id={headingId} className="m-0 type-label text-subtle-foreground">
        {t("checklist.label")}
      </h4>
      <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li
            key={item.id}
            className={cn(
              "flex items-center border-t border-solid border-border pr-2 first:border-t-0",
              item.indent > 0 && "pl-8",
            )}
          >
            <Checkbox
              checked={item.ticked}
              disabled
              label={
                <span
                  className={cn(
                    "type-body wrap-anywhere",
                    item.ticked && "text-subtle-foreground line-through",
                  )}
                >
                  {item.text}
                </span>
              }
              className="min-w-0"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Restores the version once the member confirms: the note takes its title, text and checklist, and
 * the version it was stays in the history.
 */
function RestoreVersion({
  noteId,
  versionId,
  onRestored,
}: {
  readonly noteId: string;
  readonly versionId: string;
  readonly onRestored: () => void;
}) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const restore = useRestoreNoteVersion(noteId);
  const [confirming, setConfirming] = useState(false);
  const notFound = problemTypeOf(restore.error) === problemTypes.notFound;

  function close() {
    setConfirming(false);
    restore.reset();
  }

  return (
    <div>
      <Button
        variant="secondary"
        iconLeft={<Icon name="undo-2" size={14} />}
        onClick={() => {
          setConfirming(true);
        }}
      >
        {t("history.restore")}
      </Button>
      <Dialog
        open={confirming}
        title={t("history.restoreTitle")}
        description={t("history.restoreBody")}
        closeLabel={t("history.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("history.cancel")}
            </Button>
            <Button
              loading={restore.isPending}
              disabled={notFound}
              onClick={() => {
                restore.mutate(versionId, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("history.restored") });
                    onRestored();
                  },
                });
              }}
            >
              {t("history.restoreConfirm")}
            </Button>
          </>
        }
      >
        {restore.isError ? (
          <Alert tone="danger">
            {notFound ? t("history.notFound") : t(commonErrorKey(restore.error), { ns: "common" })}
          </Alert>
        ) : null}
      </Dialog>
    </div>
  );
}
