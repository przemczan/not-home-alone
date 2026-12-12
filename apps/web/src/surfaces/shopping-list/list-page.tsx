import {
  ITEM_NAME_MAX_LENGTH,
  LIST_NAME_MAX_LENGTH,
  problemTypes,
  type ShoppingItem,
  type ShoppingList,
} from "@nothomealone/contracts";
import { Link } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import {
  useAddShoppingItem,
  useRenameShoppingList,
  useShoppingList,
  useTickShoppingItem,
} from "../../api/shopping-list.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { TextField } from "../../shell/text-field.tsx";
import { listsPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** One list: its name, its items to tick as bought, and, for a member who may edit, its forms. */
export function ListPage({ listId }: { readonly listId: string }) {
  const { t } = useTranslation("shopping-list");
  const details = useShoppingList(listId);
  const canEdit = useCanEdit();
  const backLink = <Link to={listsPath}>{t("list.backToLists")}</Link>;

  if (details.isError) {
    const notFound = problemTypeOf(details.error) === problemTypes.notFound;
    return (
      <>
        {backLink}
        <p role="alert">{t(notFound ? "list.notFound" : "list.loadFailed")}</p>
      </>
    );
  }
  if (!details.isSuccess) return backLink;
  const { list, items } = details.data;

  return (
    <>
      {backLink}
      <ListHeading list={list} canEdit={canEdit} />
      {canEdit ? <AddItemForm listId={list.id} /> : null}
      <Items listId={list.id} items={items} canEdit={canEdit} />
    </>
  );
}

/** The list's name, which a member who may edit renames in place. */
function ListHeading({
  list,
  canEdit,
}: {
  readonly list: ShoppingList;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("shopping-list");
  const rename = useRenameShoppingList(list.id);
  const [draft, setDraft] = useState<string | undefined>(undefined);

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
      <div className="flex flex-wrap items-center gap-3">
        <h1>{list.name}</h1>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              rename.reset();
              setDraft(list.name);
            }}
          >
            {t("list.rename")}
          </button>
        ) : null}
      </div>
    );
  }

  // While renaming, the heading stays as it is now, so the page keeps its title for screen readers.
  return (
    <>
      <h1>{list.name}</h1>
      <form onSubmit={submit}>
        <TextField
          label={t("list.name")}
          autoComplete="off"
          // The member just asked to rename it, so the field takes the focus from the button.
          autoFocus
          maxLength={LIST_NAME_MAX_LENGTH}
          required
          value={draft}
          onChange={setDraft}
        />
        {rename.isError ? (
          <p role="alert">{t(commonErrorKey(rename.error), { ns: "common" })}</p>
        ) : null}
        <div className="flex gap-3">
          <button type="submit" disabled={rename.isPending}>
            {t("list.save")}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(undefined);
            }}
          >
            {t("list.cancel")}
          </button>
        </div>
      </form>
    </>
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
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("list.addItem")}</h2>
      <form onSubmit={submit}>
        <TextField
          label={t("list.itemName")}
          autoComplete="off"
          maxLength={ITEM_NAME_MAX_LENGTH}
          required
          value={name}
          onChange={setName}
        />
        {addItem.isError ? (
          <p role="alert">{t(commonErrorKey(addItem.error), { ns: "common" })}</p>
        ) : null}
        <button type="submit" disabled={addItem.isPending}>
          {t("list.addItem")}
        </button>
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
    return member?.displayName ?? t("list.unknownMember");
  }

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("list.items")}</h2>
      {items.length === 0 ? <p>{t(canEdit ? "list.empty" : "list.emptyViewOnly")}</p> : null}
      {items.length > 0 ? (
        <ul aria-labelledby={headingId} className="flex list-none flex-col gap-3 p-0">
          {items.map((item) => (
            <li key={item.id}>
              <label>
                <input
                  type="checkbox"
                  checked={item.boughtBy !== null}
                  disabled={!canEdit || tick.isPending}
                  onChange={(event) => {
                    tick.mutate({ itemId: item.id, bought: event.target.checked });
                  }}
                />{" "}
                {item.name}
              </label>
              {/* Named once the members load: a name not found before then isn't one who left. */}
              {members.isSuccess ? (
                <span className="flex flex-wrap gap-x-4 ps-7 type-caption text-fg-3">
                  <span>{t("list.addedBy", { name: nameOf(item.addedBy) })}</span>
                  {item.boughtBy === null ? null : (
                    <span>{t("list.boughtBy", { name: nameOf(item.boughtBy) })}</span>
                  )}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {tick.isError ? <p role="alert">{t(commonErrorKey(tick.error), { ns: "common" })}</p> : null}
    </section>
  );
}
