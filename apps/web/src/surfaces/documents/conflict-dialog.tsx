import type { FamilyDocument } from "@nothomealone/contracts";
import { Button, Card, Dialog } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useOtherEditor } from "./use-people.ts";

/**
 * Someone saved or renewed the document while the member was editing it: whose version stays. It
 * names them, unless it was the member on another device or isn't known.
 */
export function ConflictDialog({
  saved,
  ownNote,
  saving,
  onBack,
  onOpenSaved,
  onSaveOwn,
}: {
  /** The document as it is now. */
  readonly saved: FamilyDocument;
  readonly ownNote: string;
  readonly saving: boolean;
  /** Goes back to the form, its changes kept. */
  readonly onBack: () => void;
  readonly onOpenSaved: () => void;
  readonly onSaveOwn: () => void;
}) {
  const { t, i18n } = useTranslation("documents");
  const name = useOtherEditor(saved);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(
    new Date(saved.updatedAt),
  );

  return (
    <Dialog
      open
      width={520}
      title={name === undefined ? t("conflict.titleUnknown") : t("conflict.title", { name })}
      description={t("conflict.savedAt", { time })}
      closeLabel={t("form.close")}
      onClose={onBack}
      actions={
        <>
          <Button variant="secondary" loading={saving} onClick={onSaveOwn}>
            {t("conflict.saveMine")}
          </Button>
          <Button disabled={saving} onClick={onOpenSaved}>
            {name === undefined ? t("conflict.openUnknown") : t("conflict.open", { name })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {saved.note === ownNote ? null : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <NoteSide
              label={
                name === undefined ? t("conflict.savedNote") : t("conflict.theirNote", { name })
              }
              note={saved.note}
            />
            <NoteSide label={t("conflict.yourNote")} note={ownNote} />
          </div>
        )}
        <p className="m-0 type-body-sm text-muted-foreground">
          {name === undefined ? t("conflict.hintUnknown") : t("conflict.hint", { name })}
        </p>
      </div>
    </Dialog>
  );
}

function NoteSide({ label, note }: { readonly label: string; readonly note: string }) {
  const { t } = useTranslation("documents");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <h3 className="m-0 type-label">{label}</h3>
      <Card padding="sm">
        <p
          className={
            note === ""
              ? "m-0 type-body text-muted-foreground"
              : "m-0 type-body whitespace-pre-wrap wrap-anywhere"
          }
        >
          {note === "" ? t("conflict.emptyNote") : note}
        </p>
      </Card>
    </div>
  );
}
