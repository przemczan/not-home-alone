import { LIST_NAME_MAX_LENGTH, problemTypes, type ShoppingList } from "@nothomealone/contracts";
import { Alert, Button, Icon, Input, PageHeader, Switch } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ShownList } from "../../api/offline/overlay.ts";
import {
  shoppingListQueryKey,
  useRenameShoppingList,
  useShoppingList,
} from "../../api/shopping-list.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { BackLink } from "./back-link.tsx";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { Items } from "./items.tsx";
import { listErrorText } from "./list-errors.ts";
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

  if (gone) return backLink;
  // A list kept in the offline copy shows even when reading it again failed.
  if (details.data === undefined) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <OfflineBanner />
        {details.isError ? (
          <Alert tone="danger">{t(notFound ? "list.notFound" : "list.loadFailed")}</Alert>
        ) : null}
      </div>
    );
  }
  const { list, items } = details.data;
  const archived = list.archivedAt !== null;
  // Its items and name change only while it isn't archived; archiving and restoring are its menu's.
  const canChange = canEdit && !archived;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ListHeading
        list={list}
        canEdit={canChange}
        backLink={backLink}
        menu={<ListMenu list={list} canEdit={canEdit} />}
      />
      <OfflineBanner />
      <DroppedChangesNotice />
      {archived ? <Alert tone="info">{t("list.archivedNotice")}</Alert> : null}
      {canChange ? <QuickAdd listId={list.id} /> : null}
      <ListView listId={list.id} items={items} canEdit={canChange} />
    </div>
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
      <div className="flex flex-col">
        <Switch label={t("showBought.label")} checked={showBought} onChange={setShowBought} />
        <Switch
          label={t("shoppingMode.label")}
          description={t("shoppingMode.description")}
          checked={shoppingMode.on}
          onChange={shoppingMode.turn}
        />
      </div>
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

/** The list's name, which a member who may edit renames in place, who made it, and its menu. */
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
  const rename = useRenameShoppingList(list.id);
  const online = useOnline();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const title = <span className="wrap-anywhere">{list.name}</span>;
  // Named once the members load: an owner not found before then isn't one who left.
  const madeBy = members.ready ? t("list.madeBy", { name: members.nameOf(list.ownerId) }) : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft?.trim() ?? "";
    if (trimmed === "" || !online) return;
    rename.mutate(trimmed, {
      onSuccess: () => {
        setDraft(undefined);
      },
    });
  }

  if (draft === undefined) {
    return (
      <PageHeader
        eyebrow={backLink}
        title={title}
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
                    rename.reset();
                    setDraft(list.name);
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
    );
  }

  // While renaming, the heading stays as it is now, so the page keeps its title for screen readers.
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={backLink} title={title} description={madeBy} />
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input
          label={t("list.name")}
          autoComplete="off"
          // The member just asked to rename it, so the field takes the focus from the button.
          autoFocus
          maxLength={LIST_NAME_MAX_LENGTH}
          required
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        {rename.isError ? <Alert tone="danger">{listErrorText(rename.error, t)}</Alert> : null}
        <div className="flex flex-wrap gap-3">
          <NeedsConnection offline={!online}>
            <Button type="submit" loading={rename.isPending} disabled={!online}>
              {t("list.save")}
            </Button>
          </NeedsConnection>
          <Button
            variant="secondary"
            onClick={() => {
              setDraft(undefined);
            }}
          >
            {t("list.cancel")}
          </Button>
        </div>
      </form>
    </div>
  );
}
