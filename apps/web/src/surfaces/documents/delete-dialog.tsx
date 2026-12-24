import type { FamilyDocument } from "@nothomealone/contracts";
import { Button, Dialog } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useDeleteDocument } from "../../api/documents.ts";
import { useOnline } from "../../shell/use-online.ts";
import { OfflineNote, SaveError } from "./document-form.tsx";

/** Asks before a document goes for good, with its files and earlier versions. */
export function DeleteDialog({
  document,
  onDeleted,
  onClose,
}: {
  readonly document: FamilyDocument;
  readonly onDeleted: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("documents");
  const online = useOnline();
  const deletion = useDeleteDocument(document.id);
  const versions = document.history.length;

  async function remove() {
    try {
      await deletion.mutateAsync();
    } catch {
      return; // The dialog shows why.
    }
    // Not mutate's own callback: it is dropped when the live event closes the page's dialog first.
    onDeleted();
  }

  return (
    <Dialog
      open
      tone="danger"
      title={t("deletion.title", { title: document.title })}
      description={
        versions === 0 ? t("deletion.body") : t("deletion.bodyWithHistory", { count: versions })
      }
      closeLabel={t("form.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("form.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={deletion.isPending}
            disabled={!online}
            onClick={() => {
              void remove();
            }}
          >
            {t("deletion.submit")}
          </Button>
        </>
      }
    >
      {online && !deletion.isError ? null : (
        <div className="flex flex-col gap-2">
          <SaveError error={deletion.error} />
          <OfflineNote online={online} />
        </div>
      )}
    </Dialog>
  );
}
