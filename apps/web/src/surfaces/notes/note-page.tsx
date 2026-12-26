import {
  NOTE_TITLE_MAX_LENGTH,
  problemTypes,
  shownMemberColour,
  type Note,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Button,
  Card,
  cn,
  Icon,
  IconButton,
  Input,
  MarkdownEditor,
  MarkdownView,
  PageHeader,
  PageLayout,
  Switch,
  useMediaQuery,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { Fragment, useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import {
  useCreateNote,
  useNoteFolders,
  usePinNote,
  useRecolourNote,
  useSaveNote,
  useShareNote,
  type NoteContent,
  type NoteSave,
} from "../../api/notes.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { MadeThroughLines } from "../../shell/made-through.tsx";
import { useMarkdownEditorLabels } from "../../shell/markdown-editor-labels.ts";
import { memberName } from "../../shell/member-name.ts";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import { RouterButtonLink, RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { BackLink } from "./back-link.tsx";
import { Checklist } from "./checklist.tsx";
import { NoteColourField } from "./colour-field.tsx";
import { FormFooter } from "./form-footer.tsx";
import { LeaveDialog, useLeaveGuard } from "./leave-guard.tsx";
import { MoveToFolderDialog } from "./move-to-folder-dialog.tsx";
import { NoteActionsMenu } from "./note-actions-menu.tsx";
import { NoteUnavailable, useOpenNote } from "./open-note.tsx";
import { noteHistoryPath, notePath, notesPath } from "./paths.ts";
import { SaveConflictPanel } from "./save-conflict-panel.tsx";
import { SavedByBanner } from "./saved-by-banner.tsx";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * One note: its title and text, which a member who may edit changes in place and saves, who saved
 * it last, its checklist, the member's own pin, archive and folder for it, and, for whoever may, its
 * colour, sharing and deleting it. It gives way to a message when the note is made private or
 * deleted while open, and drops its checklist then.
 */
export function NotePage({ noteId }: { readonly noteId: string }) {
  const open = useOpenNote(noteId);
  if (open.state !== "open") return <NoteUnavailable open={open} />;
  return <NoteDetails note={open.note} viewer={open.viewer} />;
}

/** The parts of the note's page around its text, the same however the text is shown. */
interface NoteParts {
  readonly header: ReactNode;
  readonly madeThrough: ReactNode;
  readonly checklist: ReactNode;
  readonly about: ReactNode;
}

function NoteDetails({ note, viewer }: { readonly note: Note; readonly viewer: SignedInMember }) {
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const parts: NoteParts = {
    header: (
      <NoteHeader
        note={note}
        onDeleted={() => {
          // Whatever wasn't saved went with the note.
          void navigate({ to: notesPath, ignoreBlocker: true });
        }}
      />
    ),
    // No time for the change: a checklist's change counts too, and leaves `updatedAt` as it was.
    madeThrough: <MadeThroughLines item={note} addedAt={note.createdAt} />,
    checklist: <Checklist noteId={note.id} canEdit={canEdit} />,
    about: <AboutNote note={note} viewerId={viewer.id} canEdit={canEdit} />,
  };
  if (canEdit) return <EditableNote note={note} viewerId={viewer.id} parts={parts} />;
  return (
    <NoteLayout
      parts={parts}
      above={
        <SavedByBanner
          noteId={note.id}
          viewerId={viewer.id}
          version={note.version}
          baseVersion={note.version}
          dirty={false}
        />
      }
    >
      <Card>
        <MarkdownView value={note.text} />
      </Card>
    </NoteLayout>
  );
}

/**
 * The page: the header, then the note and its checklist, with "About this note" on the right from
 * 1280px and under the checklist below that.
 */
function NoteLayout({
  parts,
  above,
  children,
}: {
  readonly parts: NoteParts;
  /** The banners above the note's card. */
  readonly above: ReactNode;
  /** The note's card. */
  readonly children: ReactNode;
}) {
  return (
    <PageLayout>
      {parts.header}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {parts.madeThrough}
          {above}
          {children}
          {parts.checklist}
        </div>
        <div className="xl:w-72 xl:flex-none">{parts.about}</div>
      </div>
    </PageLayout>
  );
}

/** The title, who saved it last, and the member's actions: Pin, History and the ⋯ menu. */
function NoteHeader({ note, onDeleted }: { readonly note: Note; readonly onDeleted: () => void }) {
  const { t } = useTranslation("notes");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  return (
    <PageHeader
      back={<BackLink />}
      title={
        <span className="wrap-anywhere">{note.title === "" ? t("untitled") : note.title}</span>
      }
      description={<SavedBy note={note} />}
      actions={
        <>
          {/* An archived note is never pinned: it is brought back first. */}
          {note.archived ? null : <PinButton noteId={note.id} pinned={note.pinned} />}
          {wide ? (
            <RouterButtonLink
              to={noteHistoryPath(note.id)}
              variant="secondary"
              iconLeft={<Icon name="history" size={14} />}
            >
              {t("history.open")}
            </RouterButtonLink>
          ) : (
            <RouterIconButtonLink
              to={noteHistoryPath(note.id)}
              variant="secondary"
              label={t("history.open")}
              icon={<Icon name="history" size={16} />}
            />
          )}
          {/* The colour has its own field in "About this note", so the menu leaves it out. */}
          <NoteActionsMenu
            note={note}
            canRecolour={false}
            offersPin={false}
            onDeleted={onDeleted}
          />
        </>
      }
    />
  );
}

/** The member's own pin of the note, a toggle; a failure shows as a toast. */
function PinButton({ noteId, pinned }: { readonly noteId: string; readonly pinned: boolean }) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const pin = usePinNote(noteId);
  return (
    <IconButton
      variant="secondary"
      label={t("filing.pin")}
      aria-pressed={pinned}
      disabled={pin.isPending}
      icon={<Icon name="pin" size={16} />}
      className={cn(pinned && "bg-accent")}
      onClick={() => {
        pin.mutate(!pinned, {
          onError: (error) => {
            toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
          },
        });
      }}
    />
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
 * The title and text, edited in place and saved when the member says so, from the version their
 * edit started. While they have changes not saved, a footer offers to save or discard them, a
 * refetch, such as a change to the note's sharing sets off, leaves them as they are, and leaving the
 * page asks first. A save refused because the note was saved since shows the newer version above
 * the member's own, to save theirs over it, keep theirs as a new note or take the newer one.
 */
function EditableNote({
  note,
  viewerId,
  parts,
}: {
  readonly note: Note;
  readonly viewerId: string;
  readonly parts: NoteParts;
}) {
  const { t } = useTranslation("notes");
  // Undefined while nothing is changed: the form then shows the note as the server has it.
  const [draft, setDraft] = useState<NoteSave | undefined>(undefined);
  const save = useSaveNote(note.id);
  const createNote = useCreateNote();
  const navigate = useNavigate();
  const editorLabels = useMarkdownEditorLabels();
  const formId = useId();
  const [needsContent, setNeedsContent] = useState(false);
  const [conflict, setConflict] = useState(false);
  const guard = useLeaveGuard(draft !== undefined);
  const shown = draft ?? { title: note.title, text: note.text, baseVersion: note.version };

  function change(content: NoteContent) {
    setDraft({ ...content, baseVersion: shown.baseVersion });
    setNeedsContent(false);
    // Only a failed save is cleared: one in flight must still rebase what is typed meanwhile.
    if (save.isError) save.reset();
  }

  function send(edited: NoteSave) {
    const content = { ...edited, title: edited.title.trim() };
    if (content.title === "" && content.text.trim() === "") {
      setNeedsContent(true);
      return;
    }
    save.mutate(content, {
      // What was typed while saving stays a change not saved yet, now from the version saved.
      onSuccess: (saved) => {
        setConflict(false);
        setDraft((current) =>
          current === edited || current === undefined
            ? undefined
            : { ...current, baseVersion: saved.version },
        );
      },
      onError: (error) => {
        setConflict(problemTypeOf(error) === problemTypes.noteSavedSince);
      },
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft !== undefined && !conflict && !save.isPending) send(draft);
  }

  function saveMine() {
    if (draft === undefined) return;
    const rebased = { ...draft, baseVersion: note.version };
    setDraft(rebased);
    send(rebased);
  }

  function keepMine() {
    if (draft === undefined) return;
    createNote.mutate(
      { title: draft.title.trim(), text: draft.text },
      {
        onSuccess: (made) => {
          setDraft(undefined);
          void navigate({ to: notePath(made.id), ignoreBlocker: true });
        },
      },
    );
  }

  function discard() {
    setDraft(undefined);
    setNeedsContent(false);
    setConflict(false);
    save.reset();
  }

  return (
    <>
      <NoteLayout
        parts={parts}
        above={
          <>
            <SavedByBanner
              noteId={note.id}
              viewerId={viewerId}
              version={note.version}
              baseVersion={draft?.baseVersion ?? note.version}
              dirty={draft !== undefined}
            />
            {conflict && draft !== undefined ? (
              <SaveConflictPanel
                note={note}
                busy={save.isPending ? "save" : createNote.isPending ? "keep" : undefined}
                onSaveMine={saveMine}
                onKeepMine={keepMine}
                onDiscardMine={discard}
              />
            ) : null}
          </>
        }
      >
        <Card>
          <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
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
              // The edge of a change not saved yet, as the focus draws it.
              className={cn(draft !== undefined && "border-ring shadow-halo")}
            />
            {needsContent ? <Alert tone="danger">{t("note.needsContent")}</Alert> : null}
            {save.isError && !conflict ? <Alert tone="danger">{t("note.saveFailed")}</Alert> : null}
            {createNote.isError ? (
              <Alert tone="danger">{t(commonErrorKey(createNote.error), { ns: "common" })}</Alert>
            ) : null}
            <p role="status" className="m-0 type-body-sm text-subtle-foreground empty:hidden">
              {save.isSuccess && draft === undefined ? t("note.saved") : null}
            </p>
          </form>
        </Card>
      </NoteLayout>
      {/* The conflict's own choices stand in for the footer's while it shows. */}
      {draft !== undefined && !conflict ? (
        <FormFooter
          status={t("note.unsaved")}
          secondaryLabel={t("note.discard")}
          onSecondary={discard}
          primaryLabel={t("note.save")}
          form={formId}
          saving={save.isPending}
          replacesBottomBar={false}
        />
      ) : null}
      <LeaveDialog guard={guard} subject="changes" />
    </>
  );
}

/**
 * "About this note": its sharing, for its owner; its colour, for a member who may change it; the
 * member's own folder for it; and who made it, when. A member who may only view sees their folder
 * alone.
 */
function AboutNote({
  note,
  viewerId,
  canEdit,
}: {
  readonly note: Note;
  readonly viewerId: string;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const owner = note.ownerId === viewerId;
  const shown = [
    owner && canEdit ? <ShareSwitch key="share" note={note} /> : null,
    canEdit ? <ColourPicker key="colour" note={note} /> : null,
    <YourFolder key="folder" note={note} />,
    // "Added by Anna through Claude", above the note, takes the place of "Made by Anna".
    canEdit && note.addedThrough === undefined ? (
      <MadeBy key="made" note={note} owner={owner} />
    ) : null,
  ].filter((part) => part !== null);
  return (
    <Card title={t("note.about")}>
      <div className="flex flex-col gap-4">
        {shown.map((part, index) => (
          <Fragment key={part.key}>
            {index === 0 ? null : (
              <hr className="m-0 border-0 border-t border-solid border-border" />
            )}
            {part}
          </Fragment>
        ))}
      </div>
    </Card>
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
        hint={t("colour.hint")}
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

/** The member's own folder for the note, which only they see, moved through Move to folder. */
function YourFolder({ note }: { readonly note: Note }) {
  const { t } = useTranslation("notes");
  const folders = useNoteFolders();
  const labelId = useId();
  const [moving, setMoving] = useState(false);
  const folder =
    note.folderId === null
      ? undefined
      : folders.data?.folders.find((candidate) => candidate.id === note.folderId);
  // A folder not loaded yet isn't No folder.
  const known = note.folderId === null || folders.isSuccess;

  return (
    <div className="flex flex-col gap-0.5">
      <span id={labelId} className="type-label text-foreground">
        {t("note.yourFolder")}
      </span>
      <div className="flex min-h-control-md items-center gap-2.5">
        <span
          aria-labelledby={labelId}
          className="flex min-w-0 flex-1 items-center gap-2 type-body text-foreground"
        >
          {!known ? null : folder === undefined ? (
            <>
              <Icon name="inbox" size={16} className="flex-none text-muted-foreground" />
              {t("filing.noFolder")}
            </>
          ) : (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "size-2.5 flex-none rounded-full",
                  memberColourSwatches[folder.colour],
                )}
              />
              <span className="min-w-0 truncate">{folder.name}</span>
            </>
          )}
        </span>
        <Button
          variant="ghost"
          aria-label={t("filing.moveTo")}
          onClick={() => {
            setMoving(true);
          }}
        >
          {t("filing.move")}
        </Button>
      </div>
      <p className="m-0 type-body-sm text-subtle-foreground">{t("note.folderHint")}</p>
      {moving ? (
        <MoveToFolderDialog
          noteId={note.id}
          folderId={note.folderId}
          onClose={() => {
            setMoving(false);
          }}
        />
      ) : null}
    </div>
  );
}

/** "Made by <name>, <day>", with their avatar; named once the members load. */
function MadeBy({ note, owner }: { readonly note: Note; readonly owner: boolean }) {
  const { t, i18n } = useTranslation("notes");
  const members = useMembers();
  if (!members.isSuccess) return null;
  const maker = members.data.members.find((member) => member.id === note.ownerId);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
    new Date(note.createdAt),
  );
  return (
    <p className="m-0 flex items-center gap-2.5 type-body-sm text-muted-foreground">
      {maker === undefined ? null : (
        // The words beside it say who it is; the avatar is decoration here.
        <span aria-hidden="true" className="grid flex-none">
          <Avatar
            name={maker.displayName}
            color={shownMemberColour(maker)}
            size="sm"
            {...(maker.avatarUrl === null ? {} : { src: maker.avatarUrl })}
          />
        </span>
      )}
      <span className="min-w-0">
        {owner
          ? t("note.madeByYou", { date })
          : t("note.madeBy", {
              name: maker === undefined ? t("note.unknownMember") : memberName(maker, t),
              date,
            })}
      </span>
    </p>
  );
}
