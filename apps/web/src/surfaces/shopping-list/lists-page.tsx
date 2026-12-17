import type { ShoppingList } from "@nothomealone/contracts";
import {
  Button,
  cn,
  Disclosure,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  PageHeader,
  PageLayout,
  type IconName,
} from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShoppingLists } from "../../api/shopping-list.ts";
import { useOnline } from "../../shell/use-online.ts";
import {
  clickableRowClasses,
  ContentCard,
  LoadFailed,
  LoadingRows,
  rowClasses,
  RowList,
} from "./content-card.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { NewListDialog } from "./list-dialogs.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { categoryOrderPath, historyPath, listPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";
import { useDeleteList } from "./use-delete-list.tsx";

/**
 * The lists the member sees, each leading to its screen: those they pinned first, then the rest,
 * oldest first; the archived ones folded away below. A member who may edit makes another in a
 * dialog, which opens the new list once made.
 */
export function ListsPage() {
  const { t } = useTranslation("shopping-list");
  const navigate = useNavigate();
  const headingId = useId();
  const archivedHeadingId = useId();
  const lists = useShoppingLists();
  const canEdit = useCanEdit();
  const [making, setMaking] = useState(false);
  const all = lists.data?.lists ?? [];
  // The server gives them oldest first; a stable sort keeps that order within each group.
  const current = all
    .filter((list) => list.archivedAt === null)
    .toSorted((a, b) => Number(b.pinned) - Number(a.pinned));
  const archived = all.filter((list) => list.archivedAt !== null);
  const newList = canEdit ? (
    <NewListButton
      onClick={() => {
        setMaking(true);
      }}
    />
  ) : null;

  function content() {
    if (lists.data === undefined) {
      return lists.isError ? (
        <LoadFailed
          title={t("lists.loadFailed")}
          retrying={lists.isFetching}
          onRetry={() => {
            void lists.refetch();
          }}
        />
      ) : (
        <LoadingRows label={t("lists.loading")} />
      );
    }
    if (all.length === 0) {
      return (
        <EmptyState
          icon="list-checks"
          title={t("lists.empty")}
          description={t(canEdit ? "lists.emptyDescription" : "lists.emptyViewOnly")}
          action={newList}
        />
      );
    }
    // Only archived lists: the card says so, and the archived ones show below it.
    if (current.length === 0) {
      return <EmptyState icon="list-checks" title={t("lists.noCurrent")} compact />;
    }
    return (
      <RowList labelledBy={headingId}>
        {current.map((list) => (
          <ListRow key={list.id} list={list} canEdit={canEdit} />
        ))}
      </RowList>
    );
  }

  return (
    <PageLayout>
      <PageHeader
        title={<span id={headingId}>{t("lists.title")}</span>}
        actions={
          <>
            <HeaderLink to={historyPath} icon="history" label={t("lists.history")} />
            <HeaderLink
              to={categoryOrderPath}
              icon="sliders-horizontal"
              label={t("lists.categoryOrder")}
            />
            {newList}
          </>
        }
      />
      <OfflineBanner />
      <DroppedChangesNotice />
      <ContentCard>{content()}</ContentCard>
      {archived.length > 0 ? (
        <Disclosure title={<span id={archivedHeadingId}>{t("lists.archived")}</span>}>
          <RowList labelledBy={archivedHeadingId}>
            {archived.map((list) => (
              <ListRow key={list.id} list={list} canEdit={canEdit} />
            ))}
          </RowList>
        </Disclosure>
      ) : null}
      {making ? (
        <NewListDialog
          onClose={() => {
            setMaking(false);
          }}
          onMade={(list) => {
            setMaking(false);
            // Items are usually added next, so the new list opens at once.
            void navigate({ to: listPath(list.id) });
          }}
        />
      ) : null}
    </PageLayout>
  );
}

/** Opens the new-list dialog; making a list needs a connection, so offline it is disabled. */
function NewListButton({ onClick }: { readonly onClick: () => void }) {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  return (
    <NeedsConnection offline={!online}>
      <Button iconLeft={<Icon name="plus" size={14} />} disabled={!online} onClick={onClick}>
        {t("lists.newList")}
      </Button>
    </NeedsConnection>
  );
}

/**
 * A link to another of the module's screens, beside the title. Under 768px only its icon shows,
 * so the title row keeps room for New list; its label stays its accessible name.
 */
function HeaderLink({
  to,
  icon,
  label,
}: {
  readonly to: string;
  readonly icon: IconName;
  readonly label: string;
}) {
  return (
    <Link
      to={to}
      title={label}
      className="inline-flex min-h-control-md min-w-control-md items-center justify-center gap-1.5 rounded-md px-2 type-label text-muted-foreground no-underline hover:text-foreground"
    >
      <Icon name={icon} size={16} />
      <span className="sr-only md:not-sr-only">{label}</span>
    </Link>
  );
}

/**
 * A list's row. The row is the link, but for its ⋯ menu at the end: the link's name reads "<list
 * name> <marks> <n items to buy>", the marks saying it is pinned or private.
 */
function ListRow({ list, canEdit }: { readonly list: ShoppingList; readonly canEdit: boolean }) {
  const { t } = useTranslation("shopping-list");
  return (
    <li className={cn(rowClasses, "flex")}>
      <Link
        to={listPath(list.id)}
        className={cn(
          clickableRowClasses,
          "flex min-h-row flex-1 items-center gap-3 px-4 py-2.5 text-foreground no-underline",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="type-body font-semibold wrap-anywhere">{list.name}</span>{" "}
            {list.pinned ? <Mark icon="pin" label={t("lists.pinned")} /> : null}
            {list.private ? <Mark icon="lock" label={t("lists.private")} /> : null}
          </span>{" "}
          <span className="type-body-sm text-subtle-foreground">
            {t("lists.openItemCount", { count: list.openItemCount })}
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
      </Link>
      <ListRowMenu list={list} canEdit={canEdit} />
    </li>
  );
}

/**
 * A list's ⋯ menu on its row, as the phone's list actions: Delete the list, asking first as on the
 * list's own ⋯ menu. None for a member who may not delete it.
 */
function ListRowMenu({
  list,
  canEdit,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const deleting = useDeleteList(list, canEdit);
  if (deleting.menuItems.length === 0) return null;
  return (
    <>
      <Menu
        align="end"
        width={240}
        items={deleting.menuItems}
        className="flex flex-none items-center pr-2"
        trigger={
          <IconButton
            label={t("listMenu.labelNamed", { name: list.name })}
            variant="ghost"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {deleting.dialog}
    </>
  );
}

/** An icon that says something of the list, named for screen readers. */
function Mark({ icon, label }: { readonly icon: IconName; readonly label: string }) {
  return (
    <span role="img" aria-label={label} className="grid flex-none text-subtle-foreground">
      <Icon name={icon} size={14} />
    </span>
  );
}
