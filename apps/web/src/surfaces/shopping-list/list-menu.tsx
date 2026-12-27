import type { ShoppingList } from "@nothomealone/contracts";
import {
  Button,
  Icon,
  IconButton,
  Menu,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import {
  useArchiveShoppingList,
  usePinShoppingList,
  useShareShoppingList,
} from "../../api/shopping-list.ts";
import { useItemActions } from "../../shell/item-actions/use-item-actions.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { ConfirmDialog } from "./confirm-dialog.tsx";
import { RenameListDialog } from "./list-dialogs.tsx";
import { listErrorText } from "./list-errors.ts";
import { categoryOrderPath, historyPath } from "./paths.ts";
import { AddSeveralForm } from "./quick-add.tsx";
import { useConnectionLabel } from "./needs-connection.tsx";
import { useDeleteList } from "./use-delete-list.tsx";

/**
 * A list's actions, each shown only to a member who may use it (docs/shopping-list/spec.md › Who
 * may do what), in groups: renaming it, adding several items and selecting items to delete need
 * edit and the list not archived; pinning it for themselves needs only view; sharing a private
 * list is its owner's; the category order and the history are links to the module's own screens;
 * archiving and restoring need edit; deleting needs edit and to be its owner, a Parent or an admin.
 * Sharing and deleting can't be undone, so each asks first. Renaming, selecting, pinning, sharing,
 * archiving and deleting need a connection: offline each is disabled, saying so under its name;
 * items added offline wait in the outbox. Other modules' actions on it, such as Send to chat,
 * follow Pin; none is offered on a private list.
 */
export function ListMenu({
  list,
  canEdit,
  onSelectItems,
  buttonRef,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
  /** Starts selecting items; undefined while there is none to select, or it has started. */
  readonly onSelectItems: (() => void) | undefined;
  /** The menu's button. */
  readonly buttonRef: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation("shopping-list");
  const navigate = useNavigate();
  const toast = useToast();
  const session = useSession();
  const pin = usePinShoppingList(list.id);
  const archive = useArchiveShoppingList(list.id);
  const share = useShareShoppingList(list.id);
  const deleting = useDeleteList(list, canEdit);
  const [confirmingShare, setConfirmingShare] = useState(false);
  const [editing, setEditing] = useState<"rename" | "add-several" | undefined>(undefined);
  const isOwner = session.data?.signedIn === true && session.data.member.id === list.ownerId;
  const archived = list.archivedAt !== null;
  // Its items and name change only while it isn't archived.
  const canChange = canEdit && !archived;
  const online = useOnline();
  const itemActions = useItemActions({
    link: { module: "shopping-list", itemId: list.id },
    title: list.name,
    private: list.private,
  });
  const label = useConnectionLabel();

  // Pinning and archiving take no confirmation, so a failure shows as a toast.
  function showError(error: unknown) {
    toast.show({ tone: "danger", title: listErrorText(error, t) });
  }

  // Archiving can be undone, so it happens at once and offers Undo (docs/design-system/spec.md ›
  // Feedback).
  function showArchived() {
    const id = toast.show({
      tone: "success",
      title: t("listMenu.archivedToast", { name: list.name }),
      action: (
        <Button
          variant="ghost"
          onClick={() => {
            toast.dismiss(id);
            archive.mutate(false, { onError: showError });
          }}
        >
          {t("listMenu.undo")}
        </Button>
      ),
    });
  }

  function close() {
    setConfirmingShare(false);
  }

  function stopEditing() {
    setEditing(undefined);
  }

  const changing: MenuItem[] = canChange
    ? [
        {
          label: label(t("list.rename")),
          icon: <Icon name="pencil" size={14} />,
          disabled: !online,
          onSelect: () => {
            setEditing("rename");
          },
        },
        {
          label: t("listMenu.addSeveral"),
          icon: <Icon name="plus" size={14} />,
          onSelect: () => {
            setEditing("add-several");
          },
        },
        ...(onSelectItems === undefined
          ? []
          : [
              {
                label: label(t("selectItems.button")),
                icon: <Icon name="list-checks" size={14} />,
                disabled: !online,
                onSelect: onSelectItems,
              },
            ]),
      ]
    : [];

  const sharing: MenuItem[] = [
    {
      label: label(t(list.pinned ? "listMenu.unpin" : "listMenu.pin")),
      icon: <Icon name={list.pinned ? "pin-off" : "pin"} size={14} />,
      disabled: !online || pin.isPending,
      onSelect: () => {
        pin.mutate(!list.pinned, { onError: showError });
      },
    },
    ...itemActions.menuItems,
    ...(canEdit && list.private && isOwner
      ? [
          {
            label: label(t("listMenu.share")),
            icon: <Icon name="share-2" size={14} />,
            disabled: !online,
            onSelect: () => {
              share.reset();
              setConfirmingShare(true);
            },
          },
        ]
      : []),
  ];

  // The module's own screens, as on the lists screen; they need no connection to open.
  const screens: MenuItem[] = [
    {
      label: t("lists.categoryOrder"),
      icon: <Icon name="list-ordered" size={14} />,
      onSelect: () => {
        void navigate({ to: categoryOrderPath });
      },
    },
    {
      label: t("lists.history"),
      icon: <Icon name="history" size={14} />,
      onSelect: () => {
        void navigate({ to: historyPath });
      },
    },
  ];

  const keeping: MenuItem[] = [
    ...(canEdit
      ? [
          {
            label: label(t(archived ? "listMenu.restore" : "listMenu.archive")),
            icon: <Icon name={archived ? "archive-restore" : "archive"} size={14} />,
            disabled: !online || archive.isPending,
            onSelect: () => {
              if (archived) archive.mutate(false, { onError: showError });
              else archive.mutate(true, { onError: showError, onSuccess: showArchived });
            },
          },
        ]
      : []),
    ...deleting.menuItems,
  ];

  // The groups there are, a divider between each two.
  const items: MenuItem[] = [changing, sharing, screens, keeping]
    .filter((group) => group.length > 0)
    .flatMap((group, index) => (index === 0 ? group : [{ divider: true }, ...group]));

  return (
    <>
      <Menu
        align="end"
        width={240}
        items={items}
        trigger={
          <IconButton
            ref={buttonRef}
            label={t("listMenu.label")}
            variant="secondary"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {itemActions.dialog}
      {editing === "rename" ? <RenameListDialog list={list} onClose={stopEditing} /> : null}
      {editing === "add-several" ? <AddSeveralForm listId={list.id} onClose={stopEditing} /> : null}
      <ConfirmDialog
        open={confirmingShare}
        destructive={false}
        title={t("shareList.title", { name: list.name })}
        body={t("shareList.body")}
        cancelLabel={t("shareList.cancel")}
        confirmLabel={t("shareList.confirm")}
        pending={share.isPending}
        error={share.error}
        onConfirm={() => {
          share.mutate(undefined, { onSuccess: close });
        }}
        onClose={close}
      />
      {/* Once deleted, the list's screen finds it gone and goes back to the lists. */}
      {deleting.dialog}
    </>
  );
}
