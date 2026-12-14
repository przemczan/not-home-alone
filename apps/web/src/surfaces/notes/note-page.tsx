import {
  NOTE_TITLE_MAX_LENGTH,
  noteDeletedEvent,
  noteHiddenEvent,
  problemTypes,
  type Note,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Dialog,
  Icon,
  Input,
  MarkdownEditor,
  MarkdownView,
  PageHeader,
  Switch,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import {
  useDeleteNote,
  useNote,
  useRecolourNote,
  useSaveNote,
  useShareNote,
  type NoteContent,
} from "../../api/notes.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { useMarkdownEditorLabels } from "../../shell/markdown-editor-labels.ts";
import { memberName } from "../../shell/member-name.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { BackLink } from "./back-link.tsx";
import { NoteColourField } from "./colour-field.tsx";
import { NoteActionsMenu } from "./note-actions-menu.tsx";
import { notesPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** Why an open note left the member's screen while they had it open. */
type Gone = "noLongerShared" | "deleted";

/**
 * One note: its title and text, which a member who may edit changes and saves, who saved it last,
 * the member's own pin, archive and folder for it, and, for whoever may, its colour, sharing and
 * deleting it. It gives way to a message when the note is made
 * private or deleted while open.
 */
export function NotePage({ noteId }: { readonly noteId: string }) {
  const { t } = useTranslation("notes");
  const details = useNote(noteId);
  const session = useSession();
  const viewer = session.data?.signedIn === true ? session.data.member : undefined;
  const [gone, setGone] = useState<Gone | undefined>(undefined);

  // Its owner still sees a note they made private, on another device say.
  useLiveEvent(noteHiddenEvent.type, (event) => {
    const parsed = noteHiddenEvent.schema.safeParse(event);
    const ownerId = details.data?.ownerId;
    if (parsed.success && parsed.data.noteId === noteId && ownerId !== viewer?.id) {
      setGone("noLongerShared");
    }
  });
  useLiveEvent(noteDeletedEvent.type, (event) => {
    const parsed = noteDeletedEvent.schema.safeParse(event);
    if (parsed.success && parsed.data.noteId === noteId) setGone("deleted");
  });

  if (gone !== undefined) {
    return (
      <PageHeader title={t(`note.${gone}`)}>
        <div>
          <RouterButtonLink
            to={notesPath}
            variant="secondary"
            iconLeft={<Icon name="arrow-left" size={14} />}
          >
            {t("note.backToNotes")}
          </RouterButtonLink>
        </div>
      </PageHeader>
    );
  }
  if (details.isError) {
    const notFound = problemTypeOf(details.error) === problemTypes.notFound;
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <BackLink />
        <Alert tone="danger">{t(notFound ? "note.notFound" : "note.loadFailed")}</Alert>
      </div>
    );
  }
  if (!details.isSuccess || viewer === undefined) return <BackLink />;
  return <NoteDetails note={details.data} viewer={viewer} />;
}

function NoteDetails({ note, viewer }: { readonly note: Note; readonly viewer: SignedInMember }) {
  const { t } = useTranslation("notes");
  const canEdit = useCanEdit();
  const owner = note.ownerId === viewer.id;
  // An admin is always a Parent, so the role alone says whether they may delete a shared note.
  const canDelete = canEdit && (owner || (note.shared && viewer.role === "parent"));

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={<BackLink />}
        title={
          <span className="wrap-anywhere">{note.title === "" ? t("untitled") : note.title}</span>
        }
        description={<SavedBy note={note} />}
        actions={
          <>
            {canDelete ? <DeleteNote noteId={note.id} /> : null}
            {/* The colour has its own field below, so the menu leaves it out. */}
            <NoteActionsMenu note={note} canRecolour={false} />
          </>
        }
      />
      {owner && canEdit ? <ShareSwitch note={note} /> : null}
      {canEdit ? <ColourPicker note={note} /> : null}
      {canEdit ? <NoteForm note={note} /> : <MarkdownView value={note.text} />}
    </div>
  );
}

/** "Saved by <name>, <when>", named once the members load. */
function SavedBy({ note }: { readonly note: Note }) {
  const { t, i18n } = useTranslation("notes");
  const members = useMembers();
  if (!members.isSuccess) return null;
  const member = members.data.members.find((candidate) => candidate.id === note.updatedBy);
  const moment = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return t("note.savedBy", {
    name: member === undefined ? t("note.unknownMember") : memberName(member, t),
    time: moment.format(new Date(note.updatedAt)),
  });
}

/**
 * The title and text, saved when the member says so. While they have changes not saved, a refetch,
 * such as one another member's save sets off, leaves them as they are.
 */
function NoteForm({ note }: { readonly note: Note }) {
  const { t } = useTranslation("notes");
  const save = useSaveNote(note.id);
  const editorLabels = useMarkdownEditorLabels();
  // Undefined while nothing is changed: the form then shows the note as the server has it.
  const [draft, setDraft] = useState<NoteContent | undefined>(undefined);
  const [needsContent, setNeedsContent] = useState(false);
  const shown = draft ?? { title: note.title, text: note.text };

  function change(content: NoteContent) {
    setDraft(content);
    setNeedsContent(false);
    save.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft === undefined) return;
    const content = { title: draft.title.trim(), text: draft.text };
    if (content.title === "" && content.text.trim() === "") {
      setNeedsContent(true);
      return;
    }
    save.mutate(content, {
      // What was typed while saving stays a change not saved yet.
      onSuccess: () => {
        setDraft((current) => (current === draft ? undefined : current));
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input
        label={t("note.noteTitle")}
        autoComplete="off"
        maxLength={NOTE_TITLE_MAX_LENGTH}
        value={shown.title}
        onChange={(event) => {
          change({ ...shown, title: event.target.value });
        }}
      />
      <MarkdownEditor
        label={t("note.text")}
        value={shown.text}
        onChange={(text) => {
          change({ ...shown, text });
        }}
        labels={editorLabels}
      />
      {needsContent ? <Alert tone="danger">{t("note.needsContent")}</Alert> : null}
      {save.isError ? <Alert tone="danger">{t("note.saveFailed")}</Alert> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={save.isPending} disabled={draft === undefined}>
          {t("note.save")}
        </Button>
        <p role="status" className="m-0 type-body-sm text-fg-3">
          {save.isSuccess && draft === undefined ? t("note.saved") : null}
        </p>
      </div>
    </form>
  );
}

/** The owner's switch: on shares the note with the family, off makes it private again. */
function ShareSwitch({ note }: { readonly note: Note }) {
  const { t } = useTranslation("notes");
  const share = useShareNote(note.id);
  return (
    <div className="flex flex-col gap-3">
      <Switch
        checked={note.shared}
        disabled={share.isPending}
        onChange={(shared) => {
          share.mutate(shared);
        }}
        label={t("share.label")}
        description={t(note.shared ? "share.sharedHint" : "share.privateHint")}
      />
      {share.isError ? (
        <Alert tone="danger">{t(commonErrorKey(share.error), { ns: "common" })}</Alert>
      ) : null}
    </div>
  );
}

/** The note's colour, the same for every member, saved as soon as it is picked. */
function ColourPicker({ note }: { readonly note: Note }) {
  const { t } = useTranslation("notes");
  const recolour = useRecolourNote(note.id);
  return (
    <div className="flex flex-col gap-3">
      <NoteColourField
        value={recolour.isPending ? recolour.variables : note.colour}
        disabled={recolour.isPending}
        onChange={(colour) => {
          recolour.mutate(colour);
        }}
      />
      {recolour.isError ? (
        <Alert tone="danger">{t(commonErrorKey(recolour.error), { ns: "common" })}</Alert>
      ) : null}
    </div>
  );
}

/** Deletes the note once the member confirms, then leads back to the notes. */
function DeleteNote({ noteId }: { readonly noteId: string }) {
  const { t } = useTranslation("notes");
  const deleteNote = useDeleteNote(noteId);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  function close() {
    setConfirming(false);
    deleteNote.reset();
  }

  return (
    <>
      <Button
        variant="danger-ghost"
        iconLeft={<Icon name="trash-2" size={14} />}
        onClick={() => {
          setConfirming(true);
        }}
      >
        {t("delete.action")}
      </Button>
      <Dialog
        open={confirming}
        tone="danger"
        title={t("delete.title")}
        description={t("delete.body")}
        closeLabel={t("delete.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("delete.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={deleteNote.isPending}
              onClick={() => {
                // Not mutate's onSuccess: the note's own deleted event may reach this tab before
                // the answer does and replace this screen, and an unmounted mutate calls nothing.
                void deleteNote.mutateAsync().then(
                  () => navigate({ to: notesPath }),
                  // The dialog shows the failure.
                  () => undefined,
                );
              }}
            >
              {t("delete.confirm")}
            </Button>
          </>
        }
      >
        {deleteNote.isError ? <Alert tone="danger">{t("delete.failed")}</Alert> : null}
      </Dialog>
    </>
  );
}
