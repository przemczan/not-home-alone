import type { NoteSummary } from "@nothomealone/contracts";
import { Alert, Button, Dialog, Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useDeleteNote } from "../../api/notes.ts";
import { useSession } from "../../api/session.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** What deleting reads of a note: who owns it and whether it is shared, and its title to ask by. */
export type NoteForDelete = Pick<NoteSummary, "id" | "title" | "ownerId" | "shared">;

/**
 * Whether the member may delete the note (docs/notes/spec.md): its owner, or a Parent once it is
 * shared, and either only with edit. An admin is always a Parent, so the role alone says it.
 */
export function useCanDelete(note: Pick<NoteForDelete, "ownerId" | "shared">): boolean {
  const canEdit = useCanEdit();
  const session = useSession();
  const viewer = session.data?.signedIn === true ? session.data.member : undefined;
  if (!canEdit || viewer === undefined) return false;
  return note.ownerId === viewer.id || (note.shared && viewer.role === "parent");
}

/**
 * Asks before deleting the note, since deleting is final, and deletes it once confirmed. Rendered
 * only while open; a failure shows in the dialog.
 */
export function DeleteNoteDialog({
  note,
  onClose,
  onDeleted,
}: {
  readonly note: Pick<NoteForDelete, "id" | "title">;
  readonly onClose: () => void;
  /** Called once the note is deleted, after the dialog asks to close. */
  readonly onDeleted?: () => void;
}) {
  const { t } = useTranslation("notes");
  const deleteNote = useDeleteNote(note.id);

  return (
    <Dialog
      open
      tone="danger"
      title={t("delete.title", { title: note.title === "" ? t("untitled") : note.title })}
      description={t("delete.body")}
      closeLabel={t("delete.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("delete.cancel")}
          </Button>
          <Button
            variant="danger"
            iconLeft={<Icon name="trash-2" size={14} />}
            loading={deleteNote.isPending}
            onClick={() => {
              // Not mutate's onSuccess: the note's own deleted event, or the list's refetch, may
              // unmount this dialog before the answer is read, and an unmounted mutate calls nothing.
              void deleteNote.mutateAsync().then(
                () => {
                  onClose();
                  return onDeleted?.();
                },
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
  );
}
