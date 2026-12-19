import { Alert, Button, Dialog, Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useDeleteLocationHistory } from "../api/location.ts";
import { commonErrorKey } from "./errors.ts";

/**
 * Asks before deleting all of a member's location history, the newest position too, and says what
 * backups still hold: the member's own, on their Sharing tab, or a Child's, on their Permissions
 * tab. Rendered only while open.
 */
export function DeleteLocationHistoryDialog({
  memberId,
  title,
  body,
  onDeleted,
  onClose,
}: {
  readonly memberId: string;
  /** The question, naming whose history goes. */
  readonly title: string;
  /** What deleting it does. */
  readonly body: string;
  readonly onDeleted: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("location");
  const deleteHistory = useDeleteLocationHistory();
  return (
    <Dialog
      open
      tone="danger"
      title={title}
      description={body}
      closeLabel={t("sharing.deleteDialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("sharing.deleteDialog.cancel")}
          </Button>
          <Button
            variant="danger"
            iconLeft={<Icon name="trash-2" size={14} />}
            loading={deleteHistory.isPending}
            onClick={() => {
              void deleteHistory.mutateAsync(memberId).then(
                () => {
                  onClose();
                  return onDeleted();
                },
                // The dialog shows the failure.
                () => undefined,
              );
            }}
          >
            {t("sharing.deleteDialog.confirm")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 type-body-sm text-muted-foreground">
          {t("sharing.deleteDialog.backups")}
        </p>
        {deleteHistory.isError ? (
          <Alert tone="danger">{t(commonErrorKey(deleteHistory.error), { ns: "common" })}</Alert>
        ) : null}
      </div>
    </Dialog>
  );
}
