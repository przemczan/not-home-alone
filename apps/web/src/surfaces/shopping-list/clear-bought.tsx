import { Button, Icon } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useClearBoughtItems } from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { NeedsConnection } from "./needs-connection.tsx";

/**
 * Clears the bought items shown, other members' too, after a confirmation that says how many go:
 * those shown when the member confirms, so an item another member ticks off after that stays.
 * Shown at the foot of the open Bought group, only to a member who may change the list; it needs a
 * connection.
 */
export function ClearBought({
  listId,
  itemIds,
}: {
  readonly listId: string;
  /** The bought items shown. */
  readonly itemIds: readonly string[];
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
          variant="danger-ghost"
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
      {/* Cleared items can't be brought back, so it asks first. */}
      <ConfirmDialog
        open={confirming}
        title={t("clearBought.title", { count: itemIds.length })}
        body={t("clearBought.body")}
        cancelLabel={t("clearBought.cancel")}
        confirmLabel={t("clearBought.confirm")}
        pending={clear.isPending}
        error={clear.error}
        onConfirm={() => {
          clear.mutate(itemIds, { onSuccess: close });
        }}
        onClose={close}
      />
    </>
  );
}
