import type { NoteSummary } from "@nothomealone/contracts";
import { Button, useToast } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useArchiveNote } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";

/**
 * Archives the note, or brings it back from the Archive, for the member alone, then says so in a
 * toast whose Undo (there for 8 seconds) reverses it. The note leaves the list it was in, so the
 * toast is the only trace of it there.
 */
export function useArchiveWithUndo(note: Pick<NoteSummary, "id" | "title" | "archived">): {
  readonly toggle: () => void;
  readonly isPending: boolean;
} {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const archive = useArchiveNote(note.id);
  const title = note.title === "" ? t("untitled") : note.title;

  function showError(error: unknown) {
    toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
  }

  /** Says the note was archived or brought back, with Undo; answers the toast's id. */
  function showDone(archiving: boolean): string {
    const id = toast.show({
      title: t(archiving ? "filing.archived" : "filing.unarchived", { title }),
      action: (
        <Button
          variant="secondary"
          onClick={() => {
            toast.dismiss(id);
            void archive.mutateAsync(!archiving).catch(showError);
          }}
        >
          {t("filing.undo")}
        </Button>
      ),
    });
    return id;
  }

  function toggle() {
    const archiving = !note.archived;
    // mutateAsync, not mutate's callbacks: the card goes with the note it moves out of the list,
    // and an unmounted mutate calls nothing; the mutation itself still runs and fills the cache.
    void archive.mutateAsync(archiving).then(() => showDone(archiving), showError);
  }

  return { toggle, isPending: archive.isPending };
}
