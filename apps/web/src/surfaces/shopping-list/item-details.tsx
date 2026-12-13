import { ITEM_NAME_MAX_LENGTH, type ShoppingItem } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  DescriptionList,
  Dialog,
  Input,
  type DescriptionItem,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import { useDeleteShoppingItem, useEditShoppingItem } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { changesOf, draftOf, ItemFields, readDraft } from "./item-form.tsx";
import { amountOf, formatQuantity } from "./item-text.ts";
import type { MemberLookup } from "./use-member-lookup.ts";

/**
 * Whether the signed-in member may delete the item: they added it, or they are a Parent or an
 * admin (docs/shopping-list/spec.md › Who may do what). Edit on the module is checked apart.
 */
function useMayDelete(item: ShoppingItem): boolean {
  const session = useSession();
  if (session.data?.signedIn !== true) return false;
  const me = session.data.member;
  return me.id === item.addedBy || me.role === "parent" || me.isAdmin;
}

export interface ItemDetailsProps {
  readonly listId: string;
  readonly item: ShoppingItem;
  readonly members: MemberLookup;
  readonly canEdit: boolean;
  readonly onClose: () => void;
}

/**
 * An item's details in a dialog: who added and bought it, and its fields, which a member who may
 * edit changes there and, when they may, deletes after a confirmation.
 */
export function ItemDetails(props: ItemDetailsProps) {
  const { t } = useTranslation("shopping-list");
  const { listId, item, onClose } = props;
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteItem = useDeleteShoppingItem(listId);

  if (confirmingDelete) {
    return (
      <Dialog
        tone="danger"
        title={t("item.deleteConfirmTitle", { name: item.name })}
        description={t("item.deleteConfirmBody")}
        closeLabel={t("item.close")}
        onClose={onClose}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmingDelete(false);
              }}
            >
              {t("item.deleteCancel")}
            </Button>
            <Button
              variant="danger"
              loading={deleteItem.isPending}
              onClick={() => {
                deleteItem.mutate(item.id, { onSuccess: onClose });
              }}
            >
              {t("item.deleteConfirm")}
            </Button>
          </>
        }
      >
        {deleteItem.isError ? (
          <Alert tone="danger">{t(commonErrorKey(deleteItem.error), { ns: "common" })}</Alert>
        ) : null}
      </Dialog>
    );
  }
  return props.canEdit ? (
    <EditDetails
      {...props}
      onDelete={() => {
        setConfirmingDelete(true);
      }}
    />
  ) : (
    <ReadOnlyDetails {...props} />
  );
}

/** Who added it and who bought it, once the members load. */
function whoLines(item: ShoppingItem, members: MemberLookup, t: TFunction<"shopping-list">) {
  if (!members.ready) return null;
  return (
    <div className="flex flex-col gap-1 type-body text-fg-2">
      <p className="m-0">{t("item.addedBy", { name: members.nameOf(item.addedBy) })}</p>
      {item.boughtBy === null ? null : (
        <p className="m-0">{t("item.boughtBy", { name: members.nameOf(item.boughtBy) })}</p>
      )}
    </div>
  );
}

function ReadOnlyDetails({ item, members, onClose }: ItemDetailsProps) {
  const { t, i18n } = useTranslation("shopping-list");
  const fields: DescriptionItem[] = [
    {
      label: t("item.quantity"),
      value: amountOf(item, t, i18n.language) || formatQuantity(item.quantity, i18n.language),
    },
    { label: t("item.category"), value: t(`categories.${item.category}`) },
    ...(item.note === null ? [] : [{ label: t("item.note"), value: item.note }]),
  ];
  return (
    <Dialog title={item.name} closeLabel={t("item.close")} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {whoLines(item, members, t)}
        <DescriptionList items={fields} layout="stacked" />
      </div>
    </Dialog>
  );
}

function EditDetails({
  listId,
  item,
  members,
  onClose,
  onDelete,
}: ItemDetailsProps & { readonly onDelete: () => void }) {
  const { t, i18n } = useTranslation("shopping-list");
  const formId = useId();
  const editItem = useEditShoppingItem(listId);
  const mayDelete = useMayDelete(item);
  // The item as the form opened on it: another member's change meanwhile updates `item`, and the
  // fields this member left alone must not send that change back as their own.
  const [opened] = useState(item);
  const [name, setName] = useState(item.name);
  const [draft, setDraft] = useState(() => draftOf(item, i18n.language));
  const [tried, setTried] = useState(false);
  const fields = readDraft(draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    const trimmed = name.trim();
    if (trimmed === "" || fields === undefined) return;
    const changes = changesOf(opened, trimmed, fields);
    // Nothing changed: nothing to send.
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    editItem.mutate({ itemId: item.id, changes }, { onSuccess: onClose });
  }

  return (
    <Dialog
      title={item.name}
      closeLabel={t("item.close")}
      onClose={onClose}
      actions={
        <>
          {mayDelete ? (
            <Button variant="danger-ghost" onClick={onDelete} className="mr-auto">
              {t("item.delete")}
            </Button>
          ) : null}
          {/* Kept together: on a phone, Delete wraps above them rather than off the dialog. */}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t("item.cancel")}
            </Button>
            <Button type="submit" form={formId} loading={editItem.isPending}>
              {t("item.save")}
            </Button>
          </div>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {whoLines(item, members, t)}
        <Input
          label={t("item.name")}
          autoComplete="off"
          maxLength={ITEM_NAME_MAX_LENGTH}
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <ItemFields
          draft={draft}
          onChange={setDraft}
          quantityInvalid={tried && fields === undefined}
        />
        {editItem.isError ? (
          <Alert tone="danger">{t(commonErrorKey(editItem.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}
