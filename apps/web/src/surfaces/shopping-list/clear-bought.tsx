import { Alert, Button, Dialog, Icon } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClearBoughtItems } from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import { listErrorText } from "./list-errors.ts";
import { NeedsConnection } from "./needs-connection.tsx";

/**
 * Clears every bought item from the list, other members' too, after a confirmation that says how
 * many go. Shown only to a member who may edit, while a bought item exists; it needs a connection.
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
  const online = useOnline();

  function close() {
    setConfirming(false);
  }

  return (
    <>
      <NeedsConnection offline={!online}>
        <Button
          variant="secondary"
          iconLeft={<Icon name="trash-2" size={14} />}
          disabled={!online}
          onClick={() => {
            clear.reset();
            setConfirming(true);
          }}
        >
          {t("clearBought.button")}
        </Button>
      </NeedsConnection>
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
            <NeedsConnection offline={!online}>
              <Button
                variant="danger"
                loading={clear.isPending}
                disabled={!online}
                onClick={() => {
                  clear.mutate(undefined, { onSuccess: close });
                }}
              >
                {t("clearBought.confirm")}
              </Button>
            </NeedsConnection>
          </>
        }
      >
        {clear.isError ? <Alert tone="danger">{listErrorText(clear.error, t)}</Alert> : null}
      </Dialog>
    </>
  );
}
