import type { Note, NoteVersionEntry } from "@nothomealone/contracts";
import {
  Alert,
  breakpointQueries,
  Card,
  cn,
  Icon,
  PageHeader,
  PageLayout,
  useMediaQuery,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useNoteVersions } from "../../api/notes.ts";
import { BackLink } from "./back-link.tsx";
import { NoteVersionView, VersionLabel, VersionSaved } from "./note-version-view.tsx";
import { NoteUnavailable, useOpenNote } from "./open-note.tsx";
import { noteHistoryPath, notePath, noteVersionPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * A note's history, `/notes/<id>/history`: its versions, newest first, each with who saved it and
 * when, which open one by one to read and, for a member who may edit, to restore. From 1024px the
 * chosen version, the newest until one is, shows beside the list; below that the list is a page,
 * and a version (`/notes/<id>/history/<version id>`) another. The history refetches as the note or
 * its checklist changes (notes-surface.tsx), and gives way to a message as the note is deleted or
 * made private.
 */
export function NoteHistoryPage({
  noteId,
  versionId,
}: {
  readonly noteId: string;
  /** The version chosen; none for the list alone. */
  readonly versionId: string | undefined;
}) {
  const open = useOpenNote(noteId);
  if (open.state !== "open") return <NoteUnavailable open={open} />;
  return <History note={open.note} versionId={versionId} />;
}

function History({
  note,
  versionId,
}: {
  readonly note: Note;
  readonly versionId: string | undefined;
}) {
  const { t } = useTranslation("notes");
  const wide = useMediaQuery(breakpointQueries.lg);
  const canRestore = useCanEdit();
  const versions = useNoteVersions(note.id);
  const newest = versions.data?.versions[0];
  const chosenId = versionId ?? (wide ? newest?.id : undefined);

  function versionView(chosen: string, page?: Parameters<typeof NoteVersionView>[0]["page"]) {
    return (
      <NoteVersionView
        // Keyed by the version, so a restore's confirmation never carries over to another.
        key={chosen}
        noteId={note.id}
        versionId={chosen}
        current={chosen === newest?.id}
        currentNumber={newest?.number}
        canRestore={canRestore}
        {...(page === undefined ? {} : { page })}
      />
    );
  }

  if (!wide && chosenId !== undefined) {
    return (
      <PageLayout>
        {versionView(chosenId, {
          eyebrow: <BackLink to={noteHistoryPath(note.id)} label={t("history.title")} />,
        })}
      </PageLayout>
    );
  }
  return (
    <PageLayout>
      <PageHeader
        eyebrow={
          <BackLink to={notePath(note.id)} label={note.title === "" ? t("untitled") : note.title} />
        }
        title={t("history.title")}
        description={t("history.description")}
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <VersionList
          noteId={note.id}
          versions={versions}
          chosenId={chosenId}
          className="lg:w-85 lg:flex-none"
        />
        {chosenId === undefined ? null : versionView(chosenId)}
      </div>
    </PageLayout>
  );
}

/** The versions, newest first, the newest marked Current; each opens to read. */
function VersionList({
  noteId,
  versions,
  chosenId,
  className,
}: {
  readonly noteId: string;
  readonly versions: ReturnType<typeof useNoteVersions>;
  /** The version shown beside the list, if any. */
  readonly chosenId: string | undefined;
  readonly className: string;
}) {
  const { t } = useTranslation("notes");
  if (versions.isError) {
    return (
      <div className={className}>
        <Alert tone="danger">{t("history.loadFailed")}</Alert>
      </div>
    );
  }
  if (!versions.isSuccess) return null;
  const shown = versions.data.versions;
  return (
    <Card
      title={t("history.versions")}
      actions={
        <span className="type-body-sm text-muted-foreground tabular-nums">{shown.length}</span>
      }
      padding="none"
      className={className}
    >
      {shown.length === 0 ? (
        <p className="m-0 p-4 type-body text-subtle-foreground">{t("history.empty")}</p>
      ) : (
        <ul
          aria-label={t("history.versions")}
          className="m-0 flex list-none flex-col gap-0.5 p-1.5"
        >
          {shown.map((version, index) => (
            <li key={version.id}>
              <VersionEntry
                noteId={noteId}
                version={version}
                current={index === 0}
                chosen={version.id === chosenId}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** One version in the list: its number, its title, and who saved it when; it opens the version. */
function VersionEntry({
  noteId,
  version,
  current,
  chosen,
}: {
  readonly noteId: string;
  readonly version: NoteVersionEntry;
  readonly current: boolean;
  readonly chosen: boolean;
}) {
  const { t } = useTranslation("notes");
  return (
    <Link
      to={noteVersionPath(noteId, version.id)}
      aria-current={chosen ? "page" : undefined}
      className={cn(
        "relative flex w-full flex-col items-start gap-0.5 rounded-md py-2.5 pr-10 pl-3.5 text-foreground no-underline transition-colors duration-fast ease-out focus-ring-inset lg:pr-3",
        chosen ? "bg-brand-subtle" : "hover:bg-accent",
      )}
    >
      {chosen ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-2.5 left-0 w-0.75 rounded-full bg-indicator"
        />
      ) : null}
      <span className="type-label">
        <VersionLabel version={version} current={current} />
      </span>
      <span className="w-full truncate type-body">
        {version.title === "" ? t("untitled") : version.title}
      </span>
      <VersionSaved version={version} />
      {/* Below 1024px each version opens a page of its own. */}
      <Icon
        name="chevron-right"
        size={16}
        className="absolute top-1/2 right-3 -translate-y-1/2 text-subtle-foreground lg:hidden"
      />
    </Link>
  );
}
