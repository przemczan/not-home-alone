import { LIST_NAME_MAX_LENGTH, type ShoppingList } from "@nothomealone/contracts";
import { Alert, Checkbox, FormDialog, Input } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreateShoppingList, useRenameShoppingList } from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import { listErrorText } from "./list-errors.ts";

/**
 * What a list dialog shows above its actions: that saving needs a connection, once it drops while
 * the dialog is open, or else why saving failed. Lists aren't kept to send later as items are.
 */
function listDialogNotice(
  online: boolean,
  error: unknown,
  t: TFunction<"shopping-list">,
): ReactNode {
  if (!online) return <Alert tone="warning">{t("offline.needsConnection")}</Alert>;
  return error === null ? null : <Alert tone="danger">{listErrorText(error, t)}</Alert>;
}

/**
 * A list's name as typed, checked as the form pattern says (docs/design-system/spec.md › Forms):
 * when the field loses focus once changed, and on submit; a shown error clears once it has a name.
 */
function useListName(initial: string) {
  const { t } = useTranslation("shopping-list");
  const [name, setName] = useState(initial);
  const [changed, setChanged] = useState(false);
  const [needsName, setNeedsName] = useState(false);
  const trimmed = name.trim();

  return {
    trimmed,
    /** Shows the error when there is no name; true when there is one. */
    check(): boolean {
      setNeedsName(trimmed === "");
      return trimmed !== "";
    },
    field: (
      <Input
        label={t("listDialog.name")}
        autoComplete="off"
        maxLength={LIST_NAME_MAX_LENGTH}
        value={name}
        error={needsName ? t("listDialog.needsName") : undefined}
        onChange={(event) => {
          setName(event.target.value);
          setChanged(true);
          if (event.target.value.trim() !== "") setNeedsName(false);
        }}
        onBlur={() => {
          if (changed) setNeedsName(trimmed === "");
        }}
      />
    ),
  };
}

/**
 * Makes a list: its name and whether it is private. Rendered only while open, so each opening
 * starts empty; once made, `onMade` gets the list, which the lists screen opens.
 */
export function NewListDialog({
  onClose,
  onMade,
}: {
  readonly onClose: () => void;
  readonly onMade: (list: ShoppingList) => void;
}) {
  const { t } = useTranslation("shopping-list");
  const createList = useCreateShoppingList();
  const online = useOnline();
  const name = useListName("");
  const [isPrivate, setIsPrivate] = useState(false);

  function submit() {
    if (!name.check() || !online) return;
    createList.mutate({ name: name.trimmed, private: isPrivate }, { onSuccess: onMade });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("newList.title")}
      primary={{ label: t("newList.create"), loading: createList.isPending }}
      cancelLabel={t("listDialog.cancel")}
      closeLabel={t("listDialog.close")}
      error={listDialogNotice(online, createList.error, t)}
      onSubmit={submit}
    >
      {name.field}
      <Checkbox
        label={t("newList.private")}
        description={t("newList.privateHint")}
        checked={isPrivate}
        onChange={setIsPrivate}
      />
    </FormDialog>
  );
}

/** Renames a list. Rendered only while open, so each opening starts from the list's name now. */
export function RenameListDialog({
  list,
  onClose,
}: {
  readonly list: ShoppingList;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("shopping-list");
  const rename = useRenameShoppingList(list.id);
  const online = useOnline();
  const name = useListName(list.name);

  function submit() {
    if (!name.check() || !online) return;
    // The same name: nothing to send.
    if (name.trimmed === list.name) {
      onClose();
      return;
    }
    rename.mutate(name.trimmed, { onSuccess: onClose });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("renameList.title")}
      primary={{ label: t("renameList.save"), loading: rename.isPending }}
      cancelLabel={t("listDialog.cancel")}
      closeLabel={t("listDialog.close")}
      error={listDialogNotice(online, rename.error, t)}
      onSubmit={submit}
    >
      {name.field}
    </FormDialog>
  );
}
