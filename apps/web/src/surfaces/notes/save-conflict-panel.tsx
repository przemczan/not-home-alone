import type { Note } from "@nothomealone/contracts";
import { Button, Card, MarkdownView } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useMemberName } from "./use-member-name.ts";

/**
 * A save refused because the note was saved since the member's edit started: the newer title and
 * text, read-only, with who saved them, while the member's own stay in the editor; and what to keep.
 */
export function SaveConflictPanel({
  note,
  busy,
  onSaveMine,
  onKeepMine,
  onDiscardMine,
}: {
  /** The note as it is now, the newer version. */
  readonly note: Note;
  /** Which choice is being carried out, if any. */
  readonly busy: "save" | "keep" | undefined;
  readonly onSaveMine: () => void;
  readonly onKeepMine: () => void;
  readonly onDiscardMine: () => void;
}) {
  const { t } = useTranslation("notes");
  const nameOf = useMemberName();

  return (
    <Card
      title={t("conflict.title")}
      subtitle={
        nameOf === undefined ? undefined : t("conflict.savedBy", { name: nameOf(note.updatedBy) })
      }
      variant="sunken"
      footer={
        <div className="flex flex-wrap gap-3">
          <Button loading={busy === "save"} disabled={busy === "keep"} onClick={onSaveMine}>
            {t("conflict.saveMine")}
          </Button>
          <Button
            variant="secondary"
            loading={busy === "keep"}
            disabled={busy === "save"}
            onClick={onKeepMine}
          >
            {t("conflict.keepMine")}
          </Button>
          <Button variant="danger-ghost" disabled={busy !== undefined} onClick={onDiscardMine}>
            {t("conflict.discardMine")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 type-body-sm text-muted-foreground">{t("conflict.hint")}</p>
        <p className="m-0 type-body font-semibold wrap-anywhere">
          {note.title === "" ? t("untitled") : note.title}
        </p>
        <MarkdownView value={note.text} />
      </div>
    </Card>
  );
}
