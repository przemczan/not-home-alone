import { Button, Icon } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteShoppingItems } from "../../api/shopping-list.ts";
import { PageFooter } from "../../shell/page-footer.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import type { ItemSelection } from "./use-item-selection.ts";

/**
 * The actions while selecting items, stuck to the foot of the page while the list scrolls: how
 * many are picked, Select all, Cancel and Delete, which asks once for all of them. Put it after
 * the page's PageLayout.
 */
export function SelectionBar({
  listId,
  selection,
}: {
  readonly listId: string;
  readonly selection: ItemSelection;
}) {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  const deletion = useDeleteShoppingItems(listId);
  // The items the open question is about: those picked when it opened, whatever changes meanwhile.
  const [asking, setAsking] = useState<readonly string[] | undefined>(undefined);
  const count = selection.pickedIds.length;

  return (
    <PageFooter aria-label={t("selectItems.button")}>
      <div className="mx-auto flex max-w-content flex-col gap-2 py-3 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 md:justify-start">
          <span role="status" className="type-label text-foreground">
            {t("selectItems.selected", { count })}
          </span>
          <Button variant="ghost" onClick={selection.toggleAll}>
            {t(selection.allPicked ? "selectItems.clear" : "selectItems.selectAll")}
          </Button>
        </div>
        {/* Under 768px Delete takes three fifths of the width, Cancel the rest. */}
        <div className="grid grid-cols-5 gap-2 md:flex">
          <Button variant="secondary" onClick={selection.end} className="col-span-2">
            {t("selectItems.cancel")}
          </Button>
          <NeedsConnection offline={!online}>
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              disabled={!online || count === 0}
              onClick={() => {
                deletion.reset();
                setAsking(selection.pickedIds);
              }}
              className="col-span-3"
            >
              {count === 0 ? t("selectItems.pickFirst") : t("selectItems.delete", { count })}
            </Button>
          </NeedsConnection>
        </div>
      </div>
      {asking === undefined ? null : (
        <ConfirmDialog
          title={t("selectItems.title", { count: asking.length })}
          body={t("selectItems.body", { count: asking.length })}
          cancelLabel={t("selectItems.cancel")}
          confirmLabel={t("selectItems.confirm")}
          pending={deletion.isPending}
          error={deletion.error}
          onConfirm={() => {
            deletion.mutate(asking, { onSuccess: selection.end });
          }}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </PageFooter>
  );
}
