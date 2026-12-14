import { ITEM_NAME_MAX_LENGTH, type ShoppingItem } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  DescriptionList,
  Dialog,
  Icon,
  Input,
  type DescriptionItem,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteShoppingItem,
  useEditShoppingItem,
  useShoppingSuggestions,
  useStarFavourite,
  useUnstarFavourite,
} from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { changesOf, draftOf, ItemFields, readDraft } from "./item-form.tsx";
import { amountOf, formatQuantity } from "./item-text.ts";
import { listErrorText } from "./list-errors.ts";
import { NeedsConnection } from "./needs-connection.tsx";
import { favouriteNamed } from "./suggestions.ts";
import { useMayDelete } from "./use-may-delete.ts";
import type { MemberLookup } from "./use-member-lookup.ts";

export interface ItemDetailsProps {
  readonly listId: string;
  readonly item: ShoppingItem;
  readonly members: MemberLookup;
  readonly canEdit: boolean;
  readonly onClose: () => void;
}

/**
 * An item's details in a dialog: who added and bought it, and its fields, which a member who may
 * edit changes there and, when they may, deletes after a confirmation. Deleting and starring need a
 * connection; editing goes in the outbox offline too.
 */
export function ItemDetails(props: ItemDetailsProps) {
  const { t } = useTranslation("shopping-list");
  const { listId, item, onClose } = props;
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const deleteItem = useDeleteShoppingItem(listId);
  const online = useOnline();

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
            <NeedsConnection offline={!online}>
              <Button
                variant="danger"
                loading={deleteItem.isPending}
                disabled={!online}
                onClick={() => {
                  deleteItem.mutate(item.id, { onSuccess: onClose });
                }}
              >
                {t("item.deleteConfirm")}
              </Button>
            </NeedsConnection>
          </>
        }
      >
        {deleteItem.isError ? (
          <Alert tone="danger">{listErrorText(deleteItem.error, t)}</Alert>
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
    <div className="flex flex-col gap-1 type-body text-muted-foreground">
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
  const mayDelete = useMayDelete(item.addedBy);
  const online = useOnline();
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
    editItem.mutate({ itemId: item.id, itemName: item.name, changes }, { onSuccess: onClose });
  }

  return (
    <Dialog
      title={item.name}
      closeLabel={t("item.close")}
      onClose={onClose}
      actions={
        <>
          {mayDelete ? (
            <div className="mr-auto flex">
              <NeedsConnection offline={!online}>
                <Button variant="danger-ghost" disabled={!online} onClick={onDelete}>
                  {t("item.delete")}
                </Button>
              </NeedsConnection>
            </div>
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
        <FavouriteToggle name={item.name} />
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
        {editItem.isError ? <Alert tone="danger">{listErrorText(editItem.error, t)}</Alert> : null}
      </form>
    </Dialog>
  );
}

/**
 * Stars the item's name as one of the family's favourites, or unstars it: it is starred when a
 * favourite has the same name, trimmed and whatever the case.
 */
function FavouriteToggle({ name }: { readonly name: string }) {
  const { t } = useTranslation("shopping-list");
  const suggestions = useShoppingSuggestions();
  const star = useStarFavourite();
  const unstar = useUnstarFavourite();
  const online = useOnline();
  const favouriteId =
    favouriteNamed(suggestions.data?.suggestions ?? [], name)?.favouriteId ?? null;
  const failed = star.error ?? unstar.error;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex">
        <NeedsConnection offline={!online}>
          <Button
            variant="secondary"
            loading={star.isPending || unstar.isPending}
            disabled={!online || !suggestions.isSuccess}
            iconLeft={<Icon name={favouriteId === null ? "star" : "star-off"} size={14} />}
            onClick={() => {
              star.reset();
              unstar.reset();
              if (favouriteId === null) star.mutate(name);
              else unstar.mutate(favouriteId);
            }}
          >
            {t(favouriteId === null ? "favourites.star" : "favourites.unstar")}
          </Button>
        </NeedsConnection>
      </div>
      {failed === null ? null : (
        <Alert tone="danger">{t(commonErrorKey(failed), { ns: "common" })}</Alert>
      )}
    </div>
  );
}
