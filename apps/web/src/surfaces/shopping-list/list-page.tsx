import {
  ITEM_NAME_MAX_LENGTH,
  LIST_NAME_MAX_LENGTH,
  problemTypes,
  type ShoppingItem,
  type ShoppingList,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Icon,
  Input,
  PageHeader,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import {
  useAddShoppingItem,
  useRenameShoppingList,
  useShoppingList,
  useTickShoppingItem,
} from "../../api/shopping-list.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { listsPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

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
      {canEdit ? <AddItemForm listId={list.id} /> : null}
      <Items listId={list.id} items={items} canEdit={canEdit} />
    </div>
  );
}

/** Back to all the lists: a 44px-high link with an arrow. */
function BackLink() {
  const { t } = useTranslation("shopping-list");
  return (
    <Link
      to={listsPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-fg-2 no-underline hover:text-fg-1 focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("list.backToLists")}
    </Link>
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

/** A field where Enter adds the item, as one adds things to a list in a hurry. */
function AddItemForm({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const addItem = useAddShoppingItem(listId);
  const [name, setName] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    addItem.mutate(trimmed, {
      onSuccess: () => {
        setName("");
      },
    });
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {t("list.addItem")}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {/* The field and its button share one row at every width, a phone's included. */}
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <Input
              label={t("list.itemName")}
              autoComplete="off"
              maxLength={ITEM_NAME_MAX_LENGTH}
              required
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </div>
          <Button
            type="submit"
            loading={addItem.isPending}
            iconLeft={<Icon name="plus" size={14} />}
            className="flex-none"
          >
            {t("list.addItem")}
          </Button>
        </div>
        {addItem.isError ? (
          <Alert tone="danger">{t(commonErrorKey(addItem.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </section>
  );
}

/** The items, in the server's order: those to buy first, then those bought. */
function Items({
  listId,
  items,
  canEdit,
}: {
  readonly listId: string;
  readonly items: readonly ShoppingItem[];
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const members = useMembers();
  const tick = useTickShoppingItem(listId);

  function nameOf(memberId: string): string {
    const member = members.data?.members.find((candidate) => candidate.id === memberId);
    return member === undefined ? t("list.unknownMember") : memberName(member, t);
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {t("list.items")}
      </h2>
      {items.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="shopping-cart"
            title={t(canEdit ? "list.empty" : "list.emptyViewOnly")}
            compact
          />
        </Card>
      ) : null}
      {items.length > 0 ? (
        <Card padding="none">
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {items.map((item) => {
              const bought = item.boughtBy !== null;
              return (
                <li key={item.id} className="border-t border-solid border-border first:border-t-0">
                  {/* The label alone names the checkbox; who added and bought it only describes it. */}
                  <Checkbox
                    checked={bought}
                    disabled={!canEdit || tick.isPending}
                    onChange={(checked) => {
                      tick.mutate({ itemId: item.id, bought: checked });
                    }}
                    label={
                      <span
                        className={
                          bought ? "wrap-anywhere text-fg-3 line-through" : "wrap-anywhere"
                        }
                      >
                        {item.name}
                      </span>
                    }
                    description={
                      // Named once the members load: a name not found before then isn't one who left.
                      members.isSuccess ? (
                        <span className="flex flex-wrap gap-x-4">
                          <span>{t("list.addedBy", { name: nameOf(item.addedBy) })}</span>
                          {item.boughtBy === null ? null : (
                            <span>{t("list.boughtBy", { name: nameOf(item.boughtBy) })}</span>
                          )}
                        </span>
                      ) : undefined
                    }
                    className="flex min-h-row w-full gap-3 px-4 py-2.5"
                  />
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      {tick.isError ? (
        <Alert tone="danger">{t(commonErrorKey(tick.error), { ns: "common" })}</Alert>
      ) : null}
    </section>
  );
}
