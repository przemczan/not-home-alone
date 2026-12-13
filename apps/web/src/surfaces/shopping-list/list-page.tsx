import {
  LIST_NAME_MAX_LENGTH,
  problemTypes,
  type ShoppingList,
  type ShoppingListDetails,
} from "@nothomealone/contracts";
import { Alert, Button, Icon, Input, PageHeader, Switch } from "@nothomealone/design-system";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRenameShoppingList, useShoppingList } from "../../api/shopping-list.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { BackLink } from "./back-link.tsx";
import { Items } from "./items.tsx";
import { QuickAdd } from "./quick-add.tsx";
import { useCanEdit } from "./use-can-edit.ts";
import { useShoppingMode } from "./use-shopping-mode.ts";
import { useShowBought } from "./use-show-bought.ts";

/** One list: its name, its items to tick as bought, and, for a member who may edit, its forms. */
export function ListPage({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const details = useShoppingList(listId);
  const canEdit = useCanEdit();
  const backLink = <BackLink />;

  if (details.isError) {
    const notFound = problemTypeOf(details.error) === problemTypes.notFound;
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <Alert tone="danger">{t(notFound ? "list.notFound" : "list.loadFailed")}</Alert>
      </div>
    );
  }
  if (!details.isSuccess) return backLink;
  const { list, items } = details.data;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ListHeading list={list} canEdit={canEdit} backLink={backLink} />
      {canEdit ? <QuickAdd listId={list.id} /> : null}
      <ListView listId={list.id} items={items} canEdit={canEdit} />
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
  readonly items: ShoppingListDetails["items"];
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

/** The list's name, which a member who may edit renames in place. */
function ListHeading({
  list,
  canEdit,
  backLink,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
  readonly backLink: ReactNode;
}) {
  const { t } = useTranslation("shopping-list");
  const rename = useRenameShoppingList(list.id);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const title = <span className="wrap-anywhere">{list.name}</span>;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft?.trim() ?? "";
    if (trimmed === "") return;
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
        actions={
          canEdit ? (
            <Button
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => {
                rename.reset();
                setDraft(list.name);
              }}
            >
              {t("list.rename")}
            </Button>
          ) : null
        }
      />
    );
  }

  // While renaming, the heading stays as it is now, so the page keeps its title for screen readers.
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow={backLink} title={title} />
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
        {rename.isError ? (
          <Alert tone="danger">{t(commonErrorKey(rename.error), { ns: "common" })}</Alert>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={rename.isPending}>
            {t("list.save")}
          </Button>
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
