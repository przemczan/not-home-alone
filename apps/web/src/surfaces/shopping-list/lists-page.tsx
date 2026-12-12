import { LIST_NAME_MAX_LENGTH } from "@nothomealone/contracts";
import { Link } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateShoppingList, useShoppingLists } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { TextField } from "../../shell/text-field.tsx";
import { listPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** The family's lists, each leading to its screen, and a form to make another. */
export function ListsPage() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const lists = useShoppingLists();
  const canEdit = useCanEdit();

  return (
    <>
      <h1 id={headingId}>{t("lists.title")}</h1>
      {lists.isError ? <p role="alert">{t("lists.loadFailed")}</p> : null}
      {lists.isSuccess && lists.data.lists.length === 0 ? <p>{t("lists.empty")}</p> : null}
      {lists.isSuccess && lists.data.lists.length > 0 ? (
        <ul aria-labelledby={headingId} className="flex list-none flex-col gap-3 p-0">
          {lists.data.lists.map((list) => (
            <li key={list.id}>
              <Link to={listPath(list.id)}>{list.name}</Link>{" "}
              <span>{t("lists.openItemCount", { count: list.openItemCount })}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? <NewListForm /> : null}
    </>
  );
}

function NewListForm() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const createList = useCreateShoppingList();
  const [name, setName] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return;
    createList.mutate(trimmed, {
      onSuccess: () => {
        setName("");
      },
    });
  }

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("newList.title")}</h2>
      <form onSubmit={submit}>
        <TextField
          label={t("newList.name")}
          autoComplete="off"
          maxLength={LIST_NAME_MAX_LENGTH}
          required
          value={name}
          onChange={setName}
        />
        {createList.isError ? (
          <p role="alert">{t(commonErrorKey(createList.error), { ns: "common" })}</p>
        ) : null}
        <button type="submit" disabled={createList.isPending}>
          {t("newList.create")}
        </button>
      </form>
    </section>
  );
}
