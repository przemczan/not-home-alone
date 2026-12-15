import { problemTypes, type ShoppingList } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  PageLayout,
  Switch,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ShownList } from "../../api/offline/overlay.ts";
import { shoppingListQueryKey, useShoppingList } from "../../api/shopping-list.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { ContentCard, LoadFailed, LoadingRows } from "./content-card.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { Items } from "./items.tsx";
import { RenameListDialog } from "./list-dialogs.tsx";
import { ListMenu } from "./list-menu.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { listsPath } from "./paths.ts";
import { QuickAdd } from "./quick-add.tsx";
import { useCanEdit } from "./use-can-edit.ts";
import { useMemberLookup } from "./use-member-lookup.ts";
import { useShoppingMode } from "./use-shopping-mode.ts";
import { useShowBought } from "./use-show-bought.ts";

/**
 * One list: its name and who made it, its actions, its items to tick as bought, and, for a member
 * who may edit, its forms. An archived list is read-only until restored.
 */
export function ListPage({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const details = useShoppingList(listId);
  const canEdit = useCanEdit();
  const backLink = <BackLink />;
  const notFound = details.isError && problemTypeOf(details.error) === problemTypes.notFound;
  // Shown, then not found: the list was deleted, here or by another member (a live event refetches
  // it), so the member goes back to the lists, and its query goes once nothing shows it.
  const gone = notFound && details.data !== undefined;

  useEffect(() => {
    if (!gone) return;
    void navigate({ to: listsPath, replace: true }).then(() =>
      queryClient.removeQueries({ queryKey: shoppingListQueryKey(listId) }),
    );
  }, [gone, listId, navigate, queryClient]);

  if (gone)
    return <PageLayout header={<PageHeader eyebrow={backLink} title={t("list.title")} />} />;
  // A list kept in the offline copy shows even when reading it again failed.
  if (details.data === undefined) {
    return (
      <PageLayout header={<PageHeader eyebrow={backLink} title={t("list.title")} />}>
        <OfflineBanner />
        <ContentCard>
          {!details.isError ? (
            <LoadingRows label={t("list.loading")} />
          ) : notFound ? (
            <EmptyState icon="search-x" title={t("list.notFound")} />
          ) : (
            <LoadFailed
              title={t("list.loadFailed")}
              retrying={details.isFetching}
              onRetry={() => {
                void details.refetch();
              }}
            />
          )}
        </ContentCard>
      </PageLayout>
    );
  }
  const { list, items } = details.data;
  const archived = list.archivedAt !== null;
  // Its items and name change only while it isn't archived; archiving and restoring are its menu's.
  const canChange = canEdit && !archived;

  return (
    <PageLayout
      header={
        <ListHeading
          list={list}
          canEdit={canChange}
          backLink={backLink}
          menu={<ListMenu list={list} canEdit={canEdit} />}
        />
      }
    >
      <OfflineBanner />
      <DroppedChangesNotice />
      {archived ? <Alert tone="info">{t("list.archivedNotice")}</Alert> : null}
      {canChange ? <QuickAdd listId={list.id} /> : null}
      <ListView listId={list.id} items={items} canEdit={canChange} />
    </PageLayout>
  );
}

/** The display toggles, which change nothing on the server, and the items as they set them. */
function ListView({
  listId,
  items,
  canEdit,
}: {
  readonly listId: string;
  readonly items: ShownList["items"];
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const [showBought, setShowBought] = useShowBought();
  const shoppingMode = useShoppingMode(items);

  return (
    <>
      <Card padding="sm" bodyClassName="flex flex-col">
        <Switch label={t("showBought.label")} checked={showBought} onChange={setShowBought} />
        <Switch
          label={t("shoppingMode.label")}
          description={t("shoppingMode.description")}
          checked={shoppingMode.on}
          onChange={shoppingMode.turn}
        />
      </Card>
      <Items
        listId={listId}
        items={items}
        canEdit={canEdit}
        showBought={showBought}
        isNew={shoppingMode.isNew}
        onSeen={shoppingMode.see}
      />
    </>
  );
}

/**
 * The list's name, who made it, and its actions: renaming it in a dialog, for a member who may
 * edit, and its menu.
 */
function ListHeading({
  list,
  canEdit,
  backLink,
  menu,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
  readonly backLink: ReactNode;
  readonly menu: ReactNode;
}) {
  const { t } = useTranslation("shopping-list");
  const members = useMemberLookup();
  const online = useOnline();
  const [renaming, setRenaming] = useState(false);
  // Named once the members load: an owner not found before then isn't one who left.
  const madeBy = members.ready ? t("list.madeBy", { name: members.nameOf(list.ownerId) }) : null;

  return (
    <>
      <PageHeader
        eyebrow={backLink}
        title={list.name}
        description={madeBy}
        actions={
          <>
            {canEdit ? (
              <NeedsConnection offline={!online}>
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="pencil" size={14} />}
                  disabled={!online}
                  onClick={() => {
                    setRenaming(true);
                  }}
                >
                  {t("list.rename")}
                </Button>
              </NeedsConnection>
            ) : null}
            {menu}
          </>
        }
      />
      {renaming ? (
        <RenameListDialog
          list={list}
          onClose={() => {
            setRenaming(false);
          }}
        />
      ) : null}
    </>
  );
}
