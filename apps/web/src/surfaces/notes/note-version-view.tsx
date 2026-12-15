import {
  problemTypes,
  type NoteVersionChecklistItem,
  type NoteVersionEntry,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  cn,
  Dialog,
  Icon,
  MarkdownView,
  PageHeader,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNoteVersion, useRestoreNoteVersion } from "../../api/notes.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { notePath } from "./paths.ts";
import { useMemberName } from "./use-member-name.ts";

/**
 * One version of a note from its history, read-only: its title, its text and its checklist, ticked
 * items ticked. A member who may edit the note restores it, unless it is the current one; the note
 * then opens. Beside the versions it is a card with its number and who saved it; on its own page,
 * as on phones, those head the page beside `back`.
 */
export function NoteVersionView({
  noteId,
  versionId,
  current,
  currentNumber,
  canRestore,
  page,
}: {
  readonly noteId: string;
  readonly versionId: string;
  /** Whether it is the newest version, which the note is now. */
  readonly current: boolean;
  /** The newest version's number, once the history loads. */
  readonly currentNumber: number | undefined;
  readonly canRestore: boolean;
  /** On its own page: the way back, at the start of its title row. Beside the versions when left out. */
  readonly page?: { readonly back: ReactNode };
}) {
  const { t } = useTranslation("notes");
  const version = useNoteVersion(noteId, versionId);
  const notFound = problemTypeOf(version.error) === problemTypes.notFound;
  const label = version.isSuccess ? (
    <VersionLabel version={version.data} current={current} />
  ) : null;
  const saved = version.isSuccess ? <VersionSaved version={version.data} /> : null;

  const failure = version.isError ? (
    <Alert tone="danger">{t(notFound ? "history.notFound" : "history.versionLoadFailed")}</Alert>
  ) : null;
  const body = version.isSuccess ? (
    <Card
      {...(page === undefined
        ? { title: label, subtitle: <span className="flex flex-col">{saved}</span> }
        : {})}
      footer={
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 min-w-0 flex-1">
            {current
              ? t("history.isCurrent")
              : currentNumber === undefined
                ? null
                : t("history.nowAt", { number: currentNumber })}
          </p>
          {canRestore && !current ? <RestoreVersion noteId={noteId} versionId={versionId} /> : null}
        </div>
      }
    >
      <VersionContent
        title={version.data.title}
        text={version.data.text}
        items={version.data.checklistItems}
        titleLevel={page === undefined ? "h4" : "h2"}
      />
    </Card>
  ) : null;

  if (page === undefined) {
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {failure}
        {body}
      </div>
    );
  }
  return (
    <>
      <PageHeader
        back={page.back}
        title={label ?? t("history.title")}
        description={saved === null ? undefined : <span className="flex flex-col">{saved}</span>}
      />
      {failure}
      {body}
    </>
  );
}

/** The version's title, its text, and its checklist when it had one. */
function VersionContent({
  title,
  text,
  items,
  titleLevel: Title,
}: {
  readonly title: string;
  readonly text: string;
  readonly items: readonly NoteVersionChecklistItem[];
  /** Under the page's title, or under the card's beside the versions. */
  readonly titleLevel: "h2" | "h4";
}) {
  const { t } = useTranslation("notes");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Title className="m-0 type-section-title wrap-anywhere">
          {title === "" ? t("untitled") : title}
        </Title>
        <MarkdownView value={text} />
      </div>
      {items.length > 0 ? <VersionChecklist items={items} /> : null}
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
    <span className="flex flex-wrap items-center gap-2">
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
        <span className="inline-flex items-center gap-1 type-caption text-muted-foreground">
          <Icon name="undo-2" size={14} />
          {t("history.restoredFrom", { number: version.restoredFromNumber })}
        </span>
      )}
      <span className="type-caption text-subtle-foreground">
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
    <div className="flex flex-col gap-2">
      <p id={headingId} className="m-0 type-label text-subtle-foreground">
        {t("checklist.label")}
      </p>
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
    </div>
  );
}

/**
 * Restores the version once the member confirms: the note takes its title, text and checklist, the
 * version it was stays in the history, and the note opens.
 */
function RestoreVersion({
  noteId,
  versionId,
}: {
  readonly noteId: string;
  readonly versionId: string;
}) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const navigate = useNavigate();
  const restore = useRestoreNoteVersion(noteId);
  const [confirming, setConfirming] = useState(false);
  const notFound = problemTypeOf(restore.error) === problemTypes.notFound;

  function close() {
    setConfirming(false);
    restore.reset();
  }

  return (
    <>
      <Button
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
                    void navigate({ to: notePath(noteId) });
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
    </>
  );
}
