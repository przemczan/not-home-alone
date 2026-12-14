import { problemTypes, type NoteSummary } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useCreateNote, useNotes } from "../../api/notes.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { FolderBar } from "./folder-bar.tsx";
import { NoteCard } from "./note-card.tsx";
import { newChecklistHref, newNotePath, notesPath, type NotesSearch } from "./paths.ts";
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
 * bar picks: their pinned notes first under "Pinned", then the "Other" ones, each leading to its
 * screen. Archive shows the archived ones, none pinned.
 */
export function NotesPage({ search }: { readonly search: NotesSearch }) {
  const { t } = useTranslation("notes");
  const archived = search.archived === true;
  const notes = useNotes({ folder: search.folder, archived });
  const canEdit = useCanEdit();
  const folderGone =
    search.folder !== undefined && problemTypeOf(notes.error) === problemTypes.notFound;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t("list.title")}
        actions={
          canEdit ? (
            <>
              <NewChecklistButton />
              <RouterButtonLink to={newNotePath} iconLeft={<Icon name="plus" size={14} />}>
                {t("list.newNote")}
              </RouterButtonLink>
            </>
          ) : null
        }
      />
      <FolderBar search={search} />
      {folderGone ? (
        <Alert tone="warning">
          {t("folders.notFound")}{" "}
          <RouterButtonLink to={notesPath} variant="secondary">
            {t("folders.all")}
          </RouterButtonLink>
        </Alert>
      ) : null}
      {notes.isError && !folderGone ? <Alert tone="danger">{t("list.loadFailed")}</Alert> : null}
      {notes.isSuccess && notes.data.notes.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="notebook-pen" title={t(emptyKey(search, canEdit))} compact />
        </Card>
      ) : null}
      {notes.isSuccess && notes.data.notes.length > 0 ? (
        <NoteSections notes={notes.data.notes} canEdit={canEdit} />
      ) : null}
    </div>
  );
}

/**
 * Makes a private note to hold a checklist and opens it, ready for its first item. A note needs a
 * title or some text, and a checklist's note starts with no text, so it is titled "Checklist".
 */
function NewChecklistButton() {
  const { t } = useTranslation("notes");
  const createNote = useCreateNote();
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <Button
      variant="secondary"
      iconLeft={<Icon name="list-checks" size={14} />}
      loading={createNote.isPending}
      onClick={() => {
        createNote.mutate(
          { title: t("checklist.defaultTitle"), text: "" },
          {
            onSuccess: (note) => {
              void navigate({ href: newChecklistHref(note.id) });
            },
            onError: (error) => {
              toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
            },
          },
        );
      }}
    >
      {t("list.newChecklist")}
    </Button>
  );
}

/** What an empty place of the notebook says. */
function emptyKey(search: NotesSearch, canEdit: boolean): string {
  if (search.archived === true) return "filing.emptyArchive";
  if (search.folder !== undefined) return "filing.emptyFolder";
  return canEdit ? "list.empty" : "list.emptyViewOnly";
}

/** The pinned notes under "Pinned", then the rest under "Other"; one plain list when none is pinned. */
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
    return <NoteList notes={other} canEdit={canEdit} label={t("list.title")} />;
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
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-label text-subtle-foreground">
        {title}
      </h2>
      <NoteList notes={notes} canEdit={canEdit} labelledBy={headingId} />
    </section>
  );
}

function NoteList({
  notes,
  canEdit,
  label,
  labelledBy,
}: {
  readonly notes: readonly NoteSummary[];
  readonly canEdit: boolean;
  readonly label?: string;
  readonly labelledBy?: string;
}) {
  return (
    <ul
      aria-label={label}
      aria-labelledby={labelledBy}
      className="m-0 flex list-none flex-col gap-3 p-0"
    >
      {notes.map((note) => (
        <li key={note.id}>
          <NoteCard note={note} canEdit={canEdit} />
        </li>
      ))}
    </ul>
  );
}
