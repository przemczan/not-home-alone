import type { ShoppingList } from "@nothomealone/contracts";
import { Icon, type MenuItem } from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteShoppingList } from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { useConnectionLabel } from "./needs-connection.tsx";
import { useMayDelete } from "./use-may-delete.ts";

/**
 * Delete the list, for a list's ⋯ menu wherever it shows: the menu item, offered to a member with
 * edit who made the list or is a Parent or an admin (docs/shopping-list/spec.md › Who may do what),
 * and the dialog that asks first, as deleting can't be undone. It needs a connection: offline the
 * item is disabled, saying so under its name. Once deleted, the lists drop it and the list's own
 * screen finds it gone.
 */
export function useDeleteList(
  list: ShoppingList,
  canEdit: boolean,
): { readonly menuItems: MenuItem[]; readonly dialog: ReactNode } {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  const label = useConnectionLabel();
  const mayDelete = useMayDelete(list.ownerId);
  const remove = useDeleteShoppingList(list.id);
  const [confirming, setConfirming] = useState(false);

  function close() {
    setConfirming(false);
  }

  const menuItems: MenuItem[] =
    canEdit && mayDelete
      ? [
          {
            label: label(t("listMenu.delete")),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            disabled: !online,
            onSelect: () => {
              remove.reset();
              setConfirming(true);
            },
          },
        ]
      : [];

  const dialog = (
    <ConfirmDialog
      open={confirming}
      title={t("deleteList.title", { name: list.name })}
      body={t("deleteList.body")}
      cancelLabel={t("deleteList.cancel")}
      confirmLabel={t("deleteList.confirm")}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => {
        remove.mutate(undefined, { onSuccess: close });
      }}
      onClose={close}
    />
  );

  return { menuItems, dialog };
}
