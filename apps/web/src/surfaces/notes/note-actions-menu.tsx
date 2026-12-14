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
import { useArchiveNote, usePinNote, useRecolourNote } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { NoteColourField } from "./colour-field.tsx";
import { MoveToFolderDialog } from "./move-to-folder-dialog.tsx";

/** What the menu reads of a note: the member's own filing of it, and its colour. */
export type NoteForActions = Pick<
  NoteSummary,
  "id" | "folderId" | "pinned" | "archived" | "colour"
>;

/**
 * A note's actions for the member (docs/notes/spec.md › Folders, pins and archive): pinning,
 * archiving and filing it in a folder are theirs alone and need only view; its colour is the same
 * for everyone, so it is offered only to a member who may change the note.
 */
export function NoteActionsMenu({
  note,
  canRecolour,
}: {
  readonly note: NoteForActions;
  readonly canRecolour: boolean;
}) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const pin = usePinNote(note.id);
  const archive = useArchiveNote(note.id);
  const [open, setOpen] = useState<"move" | "colour" | undefined>(undefined);

  // Pinning and archiving take no confirmation, so a failure shows as a toast.
  function showError(error: unknown) {
    toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
  }

  function close() {
    setOpen(undefined);
  }

  const items: MenuItem[] = [
    // An archived note shows only in Archive, never pinned: it is brought back first.
    ...(note.archived
      ? []
      : [
          {
            label: t(note.pinned ? "filing.unpin" : "filing.pin"),
            icon: <Icon name={note.pinned ? "pin-off" : "pin"} size={14} />,
            disabled: pin.isPending,
            onSelect: () => {
              pin.mutate(!note.pinned, { onError: showError });
            },
          },
        ]),
    {
      label: t(note.archived ? "filing.unarchive" : "filing.archive"),
      icon: <Icon name={note.archived ? "archive-restore" : "archive"} size={14} />,
      disabled: archive.isPending,
      onSelect: () => {
        archive.mutate(!note.archived, { onError: showError });
      },
    },
    {
      label: t("filing.moveTo"),
      icon: <Icon name="folder-input" size={14} />,
      onSelect: () => {
        setOpen("move");
      },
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
  ];

  return (
    <>
      <Menu
        align="end"
        width={220}
        items={items}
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
