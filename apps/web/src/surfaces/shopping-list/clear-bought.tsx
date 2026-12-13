import { Alert, Button, Dialog, Icon } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClearBoughtItems } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";

/**
 * Clears every bought item from the list, other members' too, after a confirmation that says how
 * many go. Shown only to a member who may edit, while a bought item exists.
 */
export function ClearBought({
  listId,
  count,
}: {
  readonly listId: string;
  readonly count: number;
}) {
  const { t } = useTranslation("shopping-list");
  const clear = useClearBoughtItems(listId);
  const [confirming, setConfirming] = useState(false);

  function close() {
    setConfirming(false);
  }

  return (
    <>
      <Button
        variant="secondary"
        iconLeft={<Icon name="trash-2" size={14} />}
        onClick={() => {
          clear.reset();
          setConfirming(true);
        }}
      >
        {t("clearBought.button")}
      </Button>
      <Dialog
        open={confirming}
        tone="danger"
        title={t("clearBought.title", { count })}
        description={t("clearBought.body")}
        closeLabel={t("item.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("clearBought.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={clear.isPending}
              onClick={() => {
                clear.mutate(undefined, { onSuccess: close });
              }}
            >
              {t("clearBought.confirm")}
            </Button>
          </>
        }
      >
        {clear.isError ? (
          <Alert tone="danger">{t(commonErrorKey(clear.error), { ns: "common" })}</Alert>
        ) : null}
      </Dialog>
    </>
  );
}
