import { problemTypes, type ShoppingList } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Icon,
  PageHeader,
  PageLayout,
  useToast,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ShownList } from "../../api/offline/overlay.ts";
import {
  shoppingListQueryKey,
  useArchiveShoppingList,
  useShoppingList,
} from "../../api/shopping-list.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { ContentCard, LoadFailed, LoadingRows } from "./content-card.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { Items } from "./items.tsx";
import { listErrorText } from "./list-errors.ts";
import { ListMenu } from "./list-menu.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { listsPath } from "./paths.ts";
import { QuickAdd } from "./quick-add.tsx";
import { SelectionBar } from "./selection-bar.tsx";
import { useCanEdit } from "./use-can-edit.ts";
import { useItemSelection } from "./use-item-selection.ts";
import { useMemberLookup } from "./use-member-lookup.ts";
import { useShoppingMode, type ShoppingMode } from "./use-shopping-mode.ts";
import { useShowBought } from "./use-show-bought.ts";

/**
 * One list: its name and who made it, its actions, its items to tick as bought, and, for a member
 * who may edit, quick add. An archived list is read-only until restored.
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

  if (gone) return <PageLayout header={<PageHeader back={backLink} title={t("list.title")} />} />;
  // A list kept in the offline copy shows even when reading it again failed.
  if (details.data === undefined) {
    return (
      <PageLayout header={<PageHeader back={backLink} title={t("list.title")} />}>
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

  return <ListView list={list} items={items} canEdit={canEdit} canChange={canChange} />;
}

/**
 * The list as shown: its heading, its notices, quick add for a member who may change it, and its
 * items. Shopping mode and the selection are the heading's and the items' both, so they are kept
 * here. While selecting, the selection's bar stands in for quick add.
 */
function ListView({
  list,
  items,
  canEdit,
  canChange,
}: {
  readonly list: ShoppingList;
  readonly items: ShownList["items"];
  /** Whether the member may edit the module's lists, archived ones too (restoring needs it). */
  readonly canEdit: boolean;
  /** Whether the member may change this list's name and items: edit, and it isn't archived. */
  readonly canChange: boolean;
}) {
  const [showBought, setShowBought] = useShowBought();
  const shoppingMode = useShoppingMode(items);
  const selection = useItemSelection(items, canChange);
  const menuButton = useRef<HTMLButtonElement>(null);
  const toBuy = items.filter((item) => item.boughtBy === null).length;

  // However selecting ends, the bar goes with the button pressed and with its question, so focus
  // returns to where selecting started once they have gone.
  const wasSelecting = useRef(false);
  useEffect(() => {
    if (wasSelecting.current && !selection.active) menuButton.current?.focus();
    wasSelecting.current = selection.active;
  }, [selection.active]);

  return (
    <>
      <PageLayout
        // The last items' card stays clear of the bar.
        {...(selection.active ? { className: "pb-4" } : {})}
        header={
          <ListHeading
            list={list}
            toBuy={toBuy}
            viewOnly={!canEdit}
            shoppingMode={shoppingMode}
            menu={
              <ListMenu
                list={list}
                canEdit={canEdit}
                onSelectItems={
                  selection.available && !selection.active ? selection.start : undefined
                }
                buttonRef={menuButton}
              />
            }
          />
        }
      >
        <OfflineBanner />
        <DroppedChangesNotice />
        {list.archivedAt === null ? null : <ArchivedNotice list={list} canRestore={canEdit} />}
        {canChange && !selection.active ? <QuickAdd listId={list.id} /> : null}
        <Items
          listId={list.id}
          items={items}
          canEdit={canChange}
          showBought={showBought}
          onShowBoughtChange={setShowBought}
          isNew={shoppingMode.isNew}
          onSeen={shoppingMode.see}
          selection={selection}
        />
      </PageLayout>
      {selection.active ? <SelectionBar listId={list.id} selection={selection} /> : null}
    </>
  );
}

/**
 * The list's name; one line under it with how many items are left to buy and who made it, and
 * "View only" for a member who may only view; and its two controls: Shopping mode and the menu.
 */
function ListHeading({
  list,
  toBuy,
  viewOnly,
  shoppingMode,
  menu,
}: {
  readonly list: ShoppingList;
  /** How many items are left to buy, as shown, the member's waiting changes included. */
  readonly toBuy: number;
  readonly viewOnly: boolean;
  readonly shoppingMode: ShoppingMode;
  readonly menu: ReactNode;
}) {
  const { t } = useTranslation("shopping-list");
  const members = useMemberLookup();
  // Named once the members load: an owner not found before then isn't one who left.
  const madeBy = members.ready ? t("list.madeBy", { name: members.nameOf(list.ownerId) }) : null;

  return (
    <PageHeader
      back={<BackLink />}
      title={list.name}
      description={
        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span>{t("lists.openItemCount", { count: toBuy })}</span>
          {madeBy === null ? null : (
            <>
              <span aria-hidden="true">·</span>
              <span>{madeBy}</span>
            </>
          )}
          {viewOnly ? (
            <Badge size="sm" icon={<Icon name="eye" size={14} />}>
              {t("list.viewOnly")}
            </Badge>
          ) : null}
        </span>
      }
      actions={
        <>
          {/* Under 768px only its icon shows; its label stays its accessible name. */}
          <Button
            variant={shoppingMode.on ? "accent" : "secondary"}
            aria-pressed={shoppingMode.on}
            title={t("shoppingMode.description")}
            iconLeft={<Icon name="shopping-cart" size={14} />}
            onClick={() => {
              shoppingMode.turn(!shoppingMode.on);
            }}
          >
            <span className="sr-only md:not-sr-only">{t("shoppingMode.label")}</span>
          </Button>
          {menu}
        </>
      }
    />
  );
}

/**
 * Says the list is archived, so read-only, with Restore for a member who may restore it, as its
 * menu offers. Restoring needs a connection.
 */
function ArchivedNotice({
  list,
  canRestore,
}: {
  readonly list: ShoppingList;
  readonly canRestore: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const toast = useToast();
  const archive = useArchiveShoppingList(list.id);
  const online = useOnline();

  return (
    <Alert
      tone="neutral"
      action={
        canRestore ? (
          <NeedsConnection offline={!online}>
            <Button
              variant="secondary"
              iconLeft={<Icon name="archive-restore" size={14} />}
              disabled={!online}
              loading={archive.isPending}
              onClick={() => {
                archive.mutate(false, {
                  onError: (error) => {
                    toast.show({ tone: "danger", title: listErrorText(error, t) });
                  },
                });
              }}
            >
              {t("listMenu.restore")}
            </Button>
          </NeedsConnection>
        ) : null
      }
    >
      {t("list.archivedNotice")}
    </Alert>
  );
}
