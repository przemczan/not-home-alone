import type { NoteColour, NoteSummary } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Dialog,
  Icon,
  IconButton,
  Menu,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePinNote, useRecolourNote } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useItemActions } from "../../shell/item-actions/use-item-actions.tsx";
import { NoteColourField } from "./colour-field.tsx";
import { DeleteNoteDialog, useCanDelete } from "./delete-note-dialog.tsx";
import { MoveToFolderDialog } from "./move-to-folder-dialog.tsx";
import { useArchiveWithUndo } from "./use-archive-with-undo.tsx";

/** What the menu reads of a note: the member's own filing of it, its colour, and who may delete it. */
export type NoteForActions = Pick<
  NoteSummary,
  "id" | "title" | "ownerId" | "shared" | "folderId" | "pinned" | "archived" | "colour"
>;

/**
 * A note's actions for the member (docs/notes/spec.md › Folders, pins and archive): pinning,
 * archiving and filing it in a folder are theirs alone and need only view; its colour is the same
 * for everyone, so it is offered only to a member who may change the note; deleting it only to
 * whoever may (useCanDelete), once confirmed. Archiving says so in a toast with Undo. Other
 * modules' actions on it, such as Send to chat, come before Delete, on a shared note only.
 */
export function NoteActionsMenu({
  note,
  canRecolour,
  offersPin = true,
  onDeleted,
  className,
}: {
  readonly note: NoteForActions;
  readonly canRecolour: boolean;
  /** False where Pin has a button of its own beside the menu, as in the note's header. */
  readonly offersPin?: boolean;
  /** Called once the note is deleted, such as to leave its screen. */
  readonly onDeleted?: () => void;
  /** Classes for the wrapper around the ⋯ button. */
  readonly className?: string;
}) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const pin = usePinNote(note.id);
  const archive = useArchiveWithUndo(note);
  const canDelete = useCanDelete(note);
  const [open, setOpen] = useState<"move" | "colour" | "delete" | undefined>(undefined);
  const itemActions = useItemActions({
    link: { module: "notes", itemId: note.id },
    title: note.title,
    private: !note.shared,
    // A private note's link never opens, even for its owner.
    linkable: note.shared,
  });

  function close() {
    setOpen(undefined);
  }

  const items: MenuItem[] = [
    // An archived note shows only in Archive, never pinned: it is brought back first.
    ...(note.archived || !offersPin
      ? []
      : [
          {
            label: t(note.pinned ? "filing.unpin" : "filing.pin"),
            icon: <Icon name={note.pinned ? "pin-off" : "pin"} size={14} />,
            disabled: pin.isPending,
            onSelect: () => {
              // Pinning takes no confirmation, so a failure shows as a toast.
              pin.mutate(!note.pinned, {
                onError: (error) => {
                  toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
                },
              });
            },
          },
        ]),
    {
      label: t("filing.moveTo"),
      icon: <Icon name="folder-input" size={14} />,
      onSelect: () => {
        setOpen("move");
      },
    },
    {
      label: t(note.archived ? "filing.unarchive" : "filing.archive"),
      icon: <Icon name={note.archived ? "archive-restore" : "archive"} size={14} />,
      disabled: archive.isPending,
      onSelect: archive.toggle,
    },
    ...(canRecolour
      ? [
          {
            label: t("colour.change"),
            icon: <Icon name="palette" size={14} />,
            onSelect: () => {
              setOpen("colour");
            },
          },
        ]
      : []),
    ...itemActions.menuItems,
    ...(canDelete
      ? [
          { divider: true },
          {
            label: t("delete.action"),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            onSelect: () => {
              setOpen("delete");
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <Menu
        align="end"
        width={220}
        items={items}
        {...(className === undefined ? {} : { className })}
        trigger={
          <IconButton
            label={t("filing.menu")}
            variant="ghost"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {open === "move" ? (
        <MoveToFolderDialog noteId={note.id} folderId={note.folderId} onClose={close} />
      ) : null}
      {open === "colour" ? (
        <NoteColourDialog noteId={note.id} colour={note.colour} onClose={close} />
      ) : null}
      {itemActions.dialog}
      {open === "delete" ? (
        <DeleteNoteDialog
          note={note}
          onClose={close}
          {...(onDeleted === undefined ? {} : { onDeleted })}
        />
      ) : null}
    </>
  );
}

/** The note's colour, for everyone; rendered only while open, starting from its colour now. */
function NoteColourDialog({
  noteId,
  colour,
  onClose,
}: {
  readonly noteId: string;
  readonly colour: NoteColour;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("notes");
  const recolour = useRecolourNote(noteId);
  const [chosen, setChosen] = useState<NoteColour>(colour);

  return (
    <Dialog
      open
      title={t("colour.title")}
      description={t("colour.hint")}
      closeLabel={t("folders.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("folders.cancel")}
          </Button>
          <Button
            loading={recolour.isPending}
            onClick={() => {
              recolour.mutate(chosen, { onSuccess: onClose });
            }}
          >
            {t("colour.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <NoteColourField value={chosen} onChange={setChosen} />
        {recolour.isError ? (
          <Alert tone="danger">{t(commonErrorKey(recolour.error), { ns: "common" })}</Alert>
        ) : null}
      </div>
    </Dialog>
  );
}
