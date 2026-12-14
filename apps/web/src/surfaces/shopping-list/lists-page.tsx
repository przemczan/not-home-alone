import { LIST_NAME_MAX_LENGTH, type ShoppingList } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Disclosure,
  EmptyState,
  Icon,
  Input,
  PageHeader,
  type IconName,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreateShoppingList, useShoppingLists } from "../../api/shopping-list.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useOnline } from "../../shell/use-online.ts";
import { DroppedChangesNotice } from "./dropped-changes-notice.tsx";
import { NeedsConnection } from "./needs-connection.tsx";
import { OfflineBanner } from "./offline-banner.tsx";
import { categoryOrderPath, historyPath, listPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";

/**
 * The lists the member sees, each leading to its screen: those they pinned first, then the rest,
 * oldest first; the archived ones folded away below. Then a form to make another.
 */
export function ListsPage() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const archivedHeadingId = useId();
  const lists = useShoppingLists();
  const canEdit = useCanEdit();
  const all = lists.data?.lists ?? [];
  // The server gives them oldest first; a stable sort keeps that order within each group.
  const current = all
    .filter((list) => list.archivedAt === null)
    .toSorted((a, b) => Number(b.pinned) - Number(a.pinned));
  const archived = all.filter((list) => list.archivedAt !== null);

  return (
    <div className="flex min-w-0 flex-col gap-6">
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
          </>
        }
      />
      <OfflineBanner />
      <DroppedChangesNotice />
      {lists.isError && lists.data === undefined ? (
        <Alert tone="danger">{t("lists.loadFailed")}</Alert>
      ) : null}
      {lists.data !== undefined && all.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="list-checks" title={t("lists.empty")} compact />
        </Card>
      ) : null}
      {current.length > 0 ? (
        <Card padding="none">
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {current.map((list) => (
              <ListRow key={list.id} list={list} />
            ))}
          </ul>
        </Card>
      ) : null}
      {archived.length > 0 ? (
        <Disclosure title={<span id={archivedHeadingId}>{t("lists.archived")}</span>}>
          <ul aria-labelledby={archivedHeadingId} className="m-0 flex list-none flex-col p-0">
            {archived.map((list) => (
              <ListRow key={list.id} list={list} />
            ))}
          </ul>
        </Disclosure>
      ) : null}
      {canEdit ? <NewListForm /> : null}
    </div>
  );
}

/** A link to another of the module's screens, beside the title. */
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
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name={icon} size={16} />
      {label}
    </Link>
  );
}

/**
 * A list's row. The whole row is the link: its name reads "<list name> <marks> <n items to buy>",
 * the marks saying it is pinned or private.
 */
function ListRow({ list }: { readonly list: ShoppingList }) {
  const { t } = useTranslation("shopping-list");
  return (
    <li className="border-t border-solid border-border first:border-t-0">
      <Link
        to={listPath(list.id)}
        className="flex min-h-row items-center gap-3 px-4 py-2.5 text-foreground no-underline hover:bg-accent focus-visible:shadow-focus"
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
    </li>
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

function NewListForm() {
  const { t } = useTranslation("shopping-list");
  const headingId = useId();
  const createList = useCreateShoppingList();
  const online = useOnline();
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || !online) return;
    createList.mutate(
      { name: trimmed, private: isPrivate },
      {
        onSuccess: () => {
          setName("");
          setIsPrivate(false);
        },
      },
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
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
          <NeedsConnection offline={!online}>
            <Button
              type="submit"
              loading={createList.isPending}
              disabled={!online}
              className="flex-none"
            >
              {t("newList.create")}
            </Button>
          </NeedsConnection>
        </div>
        <Checkbox
          label={t("newList.private")}
          description={t("newList.privateHint")}
          checked={isPrivate}
          onChange={setIsPrivate}
        />
        {createList.isError ? (
          <Alert tone="danger">{t(commonErrorKey(createList.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </section>
  );
}
