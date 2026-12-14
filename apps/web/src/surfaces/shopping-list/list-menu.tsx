import type { ShoppingList } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Dialog,
  Icon,
  IconButton,
  Menu,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import {
  useArchiveShoppingList,
  useDeleteShoppingList,
  usePinShoppingList,
  useShareShoppingList,
} from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import { listErrorText } from "./list-errors.ts";
import { NeedsConnection } from "./needs-connection.tsx";
import { useMayDelete } from "./use-may-delete.ts";

/**
 * A list's actions, each shown only to a member who may use it (docs/shopping-list/spec.md › Who
 * may do what): pinning it for themselves needs only view; sharing a private list is its owner's;
 * archiving and restoring need edit; deleting needs edit and to be its owner, a Parent or an
 * admin. Sharing and deleting can't be undone, so each asks first. Every one needs a connection:
 * offline each is disabled, saying so under its name.
 */
export function ListMenu({
  list,
  canEdit,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const toast = useToast();
  const session = useSession();
  const mayDelete = useMayDelete(list.ownerId);
  const pin = usePinShoppingList(list.id);
  const archive = useArchiveShoppingList(list.id);
  const share = useShareShoppingList(list.id);
  const remove = useDeleteShoppingList(list.id);
  const [confirming, setConfirming] = useState<"share" | "delete" | undefined>(undefined);
  const isOwner = session.data?.signedIn === true && session.data.member.id === list.ownerId;
  const archived = list.archivedAt !== null;
  const online = useOnline();
  // A menu item has no description of its own, so the hint goes in its name.
  const label = (text: string): ReactNode =>
    online ? (
      text
    ) : (
      <span className="flex flex-col">
        <span>{text}</span>{" "}
        <span className="type-caption text-subtle-foreground">{t("offline.needsConnection")}</span>
      </span>
    );

  // Pinning and archiving take no confirmation, so a failure shows as a toast.
  function showError(error: unknown) {
    toast.show({ tone: "danger", title: listErrorText(error, t) });
  }

  function close() {
    setConfirming(undefined);
  }

  const items: MenuItem[] = [
    {
      label: label(t(list.pinned ? "listMenu.unpin" : "listMenu.pin")),
      icon: <Icon name={list.pinned ? "pin-off" : "pin"} size={14} />,
      disabled: !online || pin.isPending,
      onSelect: () => {
        pin.mutate(!list.pinned, { onError: showError });
      },
    },
    ...(canEdit && list.private && isOwner
      ? [
          {
            label: label(t("listMenu.share")),
            icon: <Icon name="share-2" size={14} />,
            disabled: !online,
            onSelect: () => {
              share.reset();
              setConfirming("share");
            },
          },
        ]
      : []),
    ...(canEdit
      ? [
          {
            label: label(t(archived ? "listMenu.restore" : "listMenu.archive")),
            icon: <Icon name={archived ? "archive-restore" : "archive"} size={14} />,
            disabled: !online || archive.isPending,
            onSelect: () => {
              archive.mutate(!archived, { onError: showError });
            },
          },
        ]
      : []),
    ...(canEdit && mayDelete
      ? [
          { divider: true },
          {
            label: label(t("listMenu.delete")),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            disabled: !online,
            onSelect: () => {
              remove.reset();
              setConfirming("delete");
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <Menu
        align="end"
        width={220}
        items={items}
        trigger={
          <IconButton
            label={t("listMenu.label")}
            variant="secondary"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      <Dialog
        open={confirming === "share"}
        title={t("shareList.title", { name: list.name })}
        description={t("shareList.body")}
        closeLabel={t("item.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("shareList.cancel")}
            </Button>
            <NeedsConnection offline={!online}>
              <Button
                loading={share.isPending}
                disabled={!online}
                onClick={() => {
                  share.mutate(undefined, { onSuccess: close });
                }}
              >
                {t("shareList.confirm")}
              </Button>
            </NeedsConnection>
          </>
        }
      >
        {share.isError ? <Alert tone="danger">{listErrorText(share.error, t)}</Alert> : null}
      </Dialog>
      {/* Once deleted, the list's screen finds it gone and goes back to the lists. */}
      <Dialog
        open={confirming === "delete"}
        tone="danger"
        title={t("deleteList.title", { name: list.name })}
        description={t("deleteList.body")}
        closeLabel={t("item.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("deleteList.cancel")}
            </Button>
            <NeedsConnection offline={!online}>
              <Button
                variant="danger"
                loading={remove.isPending}
                disabled={!online}
                onClick={() => {
                  remove.mutate();
                }}
              >
                {t("deleteList.confirm")}
              </Button>
            </NeedsConnection>
          </>
        }
      >
        {remove.isError ? <Alert tone="danger">{listErrorText(remove.error, t)}</Alert> : null}
      </Dialog>
    </>
  );
}
