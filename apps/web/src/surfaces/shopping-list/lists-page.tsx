import { LIST_NAME_MAX_LENGTH } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  Input,
  PageHeader,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateShoppingList, useShoppingLists } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { categoryOrderPath, listPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/** The family's lists, each leading to its screen, and a form to make another. */
export function ListsPage() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const lists = useShoppingLists();
  const canEdit = useCanEdit();

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={<span id={headingId}>{t("lists.title")}</span>}
        actions={
          <Link
            to={categoryOrderPath}
            className="inline-flex min-h-control-md items-center gap-1.5 type-label text-fg-2 no-underline hover:text-fg-1 focus-visible:shadow-focus"
          >
            <Icon name="sliders-horizontal" size={16} />
            {t("lists.categoryOrder")}
          </Link>
        }
      />
      {lists.isError ? <Alert tone="danger">{t("lists.loadFailed")}</Alert> : null}
      {lists.isSuccess && lists.data.lists.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="list-checks" title={t("lists.empty")} compact />
        </Card>
      ) : null}
      {lists.isSuccess && lists.data.lists.length > 0 ? (
        <Card padding="none">
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {lists.data.lists.map((list) => (
              <li key={list.id} className="border-t border-solid border-border first:border-t-0">
                {/* The whole row is the link: its name reads "<list name> <n items to buy>". */}
                <Link
                  to={listPath(list.id)}
                  className="flex min-h-row items-center gap-3 px-4 py-2.5 text-fg-1 no-underline hover:bg-control-hover focus-visible:shadow-focus"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="type-body font-semibold wrap-anywhere">{list.name}</span>{" "}
                    <span className="type-body-sm text-fg-3">
                      {t("lists.openItemCount", { count: list.openItemCount })}
                    </span>
                  </span>
                  <Icon name="chevron-right" size={16} className="flex-none text-fg-3" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {canEdit ? <NewListForm /> : null}
    </div>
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
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {t("newList.title")}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <Input
              label={t("newList.name")}
              autoComplete="off"
              maxLength={LIST_NAME_MAX_LENGTH}
              required
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </div>
          <Button type="submit" loading={createList.isPending} className="flex-none">
            {t("newList.create")}
          </Button>
        </div>
        {createList.isError ? (
          <Alert tone="danger">{t(commonErrorKey(createList.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </section>
  );
}
