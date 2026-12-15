import {
  NO_FOLDER,
  problemTypes,
  type NoteFolder,
  type NoteSummary,
} from "@nothomealone/contracts";
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  Section,
  type IconName,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useNoteFolders, useNotes } from "../../api/notes.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { FolderIntro } from "./folder-intro.tsx";
import { FolderTabs } from "./folder-tabs.tsx";
import { NoteCard } from "./note-card.tsx";
import {
  newChecklistPath,
  newNotePath,
  notesPath,
  notesViewHref,
  type NotesSearch,
} from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * Reads the notes screen's search: a folder by its id or `none`, and `archived=1` for the Archive.
 * Anything else is left out, so a hand-typed address shows All notes rather than failing.
 */
export function validateNotesSearch(search: Record<string, unknown>): NotesSearch {
  const folder = search["folder"];
  const archived = search["archived"];
  return {
    ...(typeof folder === "string" && folder !== "" ? { folder } : {}),
    ...(archived === 1 || archived === "1" || archived === true ? { archived: true } : {}),
  };
}

/**
 * The member's own notes and the family's shared ones, in the place of their notebook the folder
 * tabs pick: a chosen folder's intro first, then their pinned notes under "Pinned" and the "Other"
 * ones, each a card leading to its screen. Archive shows the archived ones, none pinned.
 */
export function NotesPage({ search }: { readonly search: NotesSearch }) {
  const { t } = useTranslation("notes");
  const archived = search.archived === true;
  const notes = useNotes({ folder: search.folder, archived });
  const folders = useNoteFolders();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const folderGone =
    search.folder !== undefined && problemTypeOf(notes.error) === problemTypes.notFound;
  const folder = archived
    ? undefined
    : folders.data?.folders.find((candidate) => candidate.id === search.folder);

  return (
    <PageLayout>
      <PageHeader
        title={t("list.title")}
        actions={
          canEdit ? (
            <>
              <NewChecklistLink collapse />
              <NewNoteLink />
            </>
          ) : null
        }
      >
        <FolderTabs search={search} />
      </PageHeader>
      {folders.isError ? <Alert tone="danger">{t("folders.loadFailed")}</Alert> : null}
      {folder === undefined ? null : (
        <FolderIntro
          folder={folder}
          onDeleted={() => {
            void navigate({ href: notesViewHref({}) });
          }}
        />
      )}
      {folderGone ? (
        <Alert tone="warning">
          {t("folders.notFound")}{" "}
          <RouterButtonLink to={notesPath} variant="secondary">
            {t("folders.all")}
          </RouterButtonLink>
        </Alert>
      ) : null}
      {notes.isPending ? (
        <Card padding="none">
          <LoadingState label={t("list.loading")} slowMessage={t("list.slow")} />
        </Card>
      ) : null}
      {notes.isError && !folderGone ? (
        <ErrorState
          title={t("list.loadFailed")}
          description={t("list.loadFailedHint")}
          onRetry={() => {
            void notes.refetch();
          }}
          retryLabel={t("list.retry")}
          retrying={notes.isFetching}
        />
      ) : null}
      {notes.isSuccess && notes.data.notes.length === 0 ? (
        <Card padding="none">
          <EmptyPlace search={search} folder={folder} canEdit={canEdit} />
        </Card>
      ) : null}
      {notes.isSuccess && notes.data.notes.length > 0 ? (
        <NoteSections notes={notes.data.notes} canEdit={canEdit} />
      ) : null}
    </PageLayout>
  );
}

/** Opens a new note. */
function NewNoteLink() {
  const { t } = useTranslation("notes");
  return (
    <RouterButtonLink to={newNotePath} iconLeft={<Icon name="plus" size={14} />}>
      {t("list.newNote")}
    </RouterButtonLink>
  );
}

/**
 * Opens a new checklist: a draft until saved, so it sends nothing. In the header it shows its icon
 * alone on a phone, so the title keeps its room; its name stays its label.
 */
function NewChecklistLink({ collapse = false }: { readonly collapse?: boolean }) {
  const { t } = useTranslation("notes");
  return (
    <RouterButtonLink
      // The href, which carries the search, wins over `to`, which the types ask for.
      to={newNotePath}
      href={newChecklistPath}
      variant="secondary"
      iconLeft={<Icon name="list-checks" size={14} />}
      className={collapse ? "max-md:w-control-md max-md:gap-0 max-md:px-0" : undefined}
    >
      <span className={collapse ? "max-md:sr-only" : undefined}>{t("list.newChecklist")}</span>
    </RouterButtonLink>
  );
}

/** What an empty place of the notebook says; only All notes offers to make a note. */
function EmptyPlace({
  search,
  folder,
  canEdit,
}: {
  readonly search: NotesSearch;
  readonly folder: NoteFolder | undefined;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const empty = emptyOf(search, folder);
  const all = search.archived !== true && search.folder === undefined;
  return (
    <EmptyState
      icon={empty.icon}
      title={t(empty.title, { name: folder?.name ?? "" })}
      description={all && !canEdit ? undefined : t(empty.description)}
      action={
        all && canEdit ? (
          <div className="flex flex-wrap justify-center gap-2">
            <NewChecklistLink />
            <NewNoteLink />
          </div>
        ) : undefined
      }
    />
  );
}

function emptyOf(
  search: NotesSearch,
  folder: NoteFolder | undefined,
): { readonly icon: IconName; readonly title: string; readonly description: string } {
  if (search.archived === true) {
    return {
      icon: "archive",
      title: "filing.emptyArchiveTitle",
      description: "filing.emptyArchive",
    };
  }
  if (search.folder === NO_FOLDER) {
    return {
      icon: "inbox",
      title: "filing.emptyNoFolderTitle",
      description: "filing.emptyNoFolder",
    };
  }
  // A folder not loaded yet has no name to say.
  if (search.folder !== undefined && folder !== undefined) {
    return { icon: "folder", title: "filing.emptyFolderTitle", description: "filing.emptyFolder" };
  }
  if (search.folder !== undefined) {
    return { icon: "folder", title: "list.emptyTitle", description: "filing.emptyFolder" };
  }
  return { icon: "notebook-pen", title: "list.emptyTitle", description: "list.empty" };
}

/** The pinned notes under "Pinned", then the rest under "Other"; one plain grid when none is pinned. */
function NoteSections({
  notes,
  canEdit,
}: {
  readonly notes: readonly NoteSummary[];
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const pinned = notes.filter((note) => note.pinned);
  const other = notes.filter((note) => !note.pinned);
  if (pinned.length === 0)
    return <NoteGrid notes={other} canEdit={canEdit} label={t("list.title")} />;
  return (
    <>
      <NoteSection title={t("filing.pinned")} notes={pinned} canEdit={canEdit} />
      {other.length > 0 ? (
        <NoteSection title={t("filing.other")} notes={other} canEdit={canEdit} />
      ) : null}
    </>
  );
}

function NoteSection({
  title,
  notes,
  canEdit,
}: {
  readonly title: string;
  readonly notes: readonly NoteSummary[];
  readonly canEdit: boolean;
}) {
  return (
    <Section
      title={
        <span className="flex items-baseline gap-2">
          {title}
          {/* The list says how many it holds; the count is for the eye. */}
          <span aria-hidden="true" className="type-label text-subtle-foreground tabular-nums">
            {notes.length}
          </span>
        </span>
      }
    >
      <NoteGrid notes={notes} canEdit={canEdit} label={title} />
    </Section>
  );
}

function NoteGrid({
  notes,
  canEdit,
  label,
}: {
  readonly notes: readonly NoteSummary[];
  readonly canEdit: boolean;
  readonly label: string;
}) {
  return (
    <ul
      aria-label={label}
      className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 md:gap-3 lg:grid-cols-3 xl:grid-cols-4"
    >
      {notes.map((note) => (
        <li key={note.id} className="flex min-w-0">
          <NoteCard note={note} canEdit={canEdit} />
        </li>
      ))}
    </ul>
  );
}
