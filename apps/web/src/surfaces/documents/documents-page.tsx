import {
  documentCategories,
  SEARCH_QUERY_MAX_LENGTH,
  type DocumentCategory,
  type DocumentSummary,
} from "@nothomealone/contracts";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  LoadingState,
  PageHeader,
  PageLayout,
  Select,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDocuments } from "../../api/documents.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useDebounced } from "../../shell/use-debounced.ts";
import { useOnline } from "../../shell/use-online.ts";
import {
  CategoryTile,
  CountedSection,
  ExpiryBadge,
  expiryText,
  WhoSees,
} from "./document-parts.tsx";
import { expiryStateOf, groupByExpiry, type ExpiryGroup } from "./expiry.ts";
import { documentPath, newDocumentPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";
import { useMemberToday } from "./use-member-today.ts";
import { usePeople, type People } from "./use-people.ts";

const SEARCH_DELAY_MS = 250;

/** How many documents a group shows before "N more"; what expires soon always shows whole. */
const SHOWN_IN_GROUP = 5;

/**
 * The documents the member sees, by what expires next, narrowed to a category or a search. The
 * search stays out of the address, as the server logs addresses.
 */
export function DocumentsPage() {
  const { t } = useTranslation("documents");
  const canEdit = useCanEdit();
  const online = useOnline();
  const [typed, setTyped] = useState("");
  const [category, setCategory] = useState<DocumentCategory | undefined>(undefined);
  const settled = useDebounced(typed.trim(), SEARCH_DELAY_MS);
  // Clearing the search shows the whole list at once.
  const query = typed.trim() === "" ? "" : settled;
  const documents = useDocuments({ query, category });
  const listed = documents.data?.documents;
  // Nothing in the list before isn't yet nothing in this one.
  const found = documents.isPlaceholderData && listed?.length === 0 ? undefined : listed;
  const narrowed = query !== "" || category !== undefined;
  const nothingAtAll = found?.length === 0 && !narrowed && typed.trim() === "";
  const offline = !online && found === undefined;

  return (
    <PageLayout>
      <PageHeader
        title={t("list.title")}
        actions={
          !canEdit ? null : offline ? (
            <Button disabled iconLeft={<Icon name="wifi-off" size={14} />}>
              {t("list.addOnline")}
            </Button>
          ) : nothingAtAll ? null : (
            <NewDocumentLink />
          )
        }
      />
      {offline ? (
        <NeedsConnection />
      ) : found === undefined && documents.isError ? (
        <ErrorState
          title={t("list.loadFailedTitle")}
          description={t("list.loadFailed")}
          onRetry={() => void documents.refetch()}
          retryLabel={t("list.tryAgain")}
          retrying={documents.isFetching}
        />
      ) : nothingAtAll ? (
        <NoDocuments canEdit={canEdit} />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <Input
              type="search"
              className="w-full md:w-90"
              aria-label={t("list.searchLabel")}
              placeholder={t("list.searchPlaceholder")}
              autoComplete="off"
              maxLength={SEARCH_QUERY_MAX_LENGTH}
              iconLeft={<Icon name="search" size={16} />}
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
            <Select
              className="w-full md:w-field-lg"
              aria-label={t("list.categoryLabel")}
              value={category ?? ""}
              options={[
                { value: "", label: t("list.everyCategory") },
                ...documentCategories.map((value) => ({ value, label: t(`categories.${value}`) })),
              ]}
              onChange={(value) => {
                setCategory(documentCategories.find((candidate) => candidate === value));
              }}
            />
          </div>
          {!online && documents.isPlaceholderData ? (
            // What is listed is of the search or category before, and the new one can't be asked.
            <NeedsConnection />
          ) : found === undefined ? (
            <Card padding="none">
              <LoadingState label={t("list.loading")} slowMessage={t("list.slow")} />
            </Card>
          ) : found.length === 0 ? (
            <NothingFound
              query={query}
              category={category}
              onEveryCategory={() => {
                setCategory(undefined);
              }}
            />
          ) : (
            <DocumentGroups documents={found} />
          )}
        </>
      )}
    </PageLayout>
  );
}

function NeedsConnection() {
  const { t } = useTranslation("documents");
  return (
    <Card padding="none">
      <EmptyState icon="wifi-off" title={t("list.offlineTitle")} description={t("list.offline")} />
    </Card>
  );
}

function NewDocumentLink({ quiet = false }: { readonly quiet?: boolean }) {
  const { t } = useTranslation("documents");
  return (
    <RouterButtonLink
      to={newDocumentPath}
      variant={quiet ? "secondary" : "primary"}
      iconLeft={<Icon name="plus" size={14} />}
    >
      {t("list.newDocument")}
    </RouterButtonLink>
  );
}

function NoDocuments({ canEdit }: { readonly canEdit: boolean }) {
  const { t } = useTranslation("documents");
  return (
    <Card padding="none">
      <EmptyState
        icon="files"
        title={t(canEdit ? "list.emptyTitle" : "list.emptyViewTitle")}
        description={t(canEdit ? "list.empty" : "list.emptyView")}
        action={canEdit ? <NewDocumentLink quiet /> : undefined}
      />
    </Card>
  );
}

function NothingFound({
  query,
  category,
  onEveryCategory,
}: {
  readonly query: string;
  readonly category: DocumentCategory | undefined;
  readonly onEveryCategory: () => void;
}) {
  const { t } = useTranslation("documents");
  const name = category === undefined ? "" : t(`categories.${category}`);
  return (
    <Card padding="none">
      <EmptyState
        icon="search"
        title={
          query === "" ? t("list.nothingInTitle", { category: name }) : t("list.nothingFoundTitle")
        }
        description={
          query === ""
            ? t("list.nothingIn")
            : category === undefined
              ? t("list.nothingFound", { query })
              : t("list.nothingFoundIn", { query, category: name })
        }
        action={
          category === undefined ? undefined : (
            <Button variant="secondary" onClick={onEveryCategory}>
              {t(query === "" ? "list.showEveryCategory" : "list.searchEveryCategory")}
            </Button>
          )
        }
      />
    </Card>
  );
}

function DocumentGroups({ documents }: { readonly documents: readonly DocumentSummary[] }) {
  const today = useMemberToday();
  const people = usePeople();
  return groupByExpiry(documents, today).map((entry) => (
    <Group
      key={entry.group}
      group={entry.group}
      documents={entry.documents}
      folds={entry.group !== "soon"}
      today={today}
      people={people}
    />
  ));
}

function Group({
  group,
  documents,
  folds,
  today,
  people,
}: {
  readonly group: ExpiryGroup;
  readonly documents: readonly DocumentSummary[];
  /** Shows the first few until the member asks for the rest. */
  readonly folds: boolean;
  readonly today: string;
  readonly people: People | undefined;
}) {
  const { t } = useTranslation("documents");
  const [unfolded, setUnfolded] = useState(false);
  const title = t(`list.groups.${group}`);
  const shown = folds && !unfolded ? documents.slice(0, SHOWN_IN_GROUP) : documents;
  const more = documents.length - shown.length;
  return (
    <CountedSection title={title} count={documents.length}>
      <Card padding="none">
        <ul aria-label={title} className="m-0 flex list-none flex-col p-0">
          {shown.map((document) => (
            <li key={document.id} className="border-t border-solid border-border first:border-t-0">
              <DocumentRow document={document} today={today} people={people} />
            </li>
          ))}
        </ul>
        {more === 0 ? null : (
          <button
            type="button"
            className="flex min-h-control-md w-full cursor-pointer items-center gap-2 border-0 border-t border-solid border-border bg-transparent px-4 type-label text-muted-foreground hover:bg-accent hover:text-foreground focus-ring-inset"
            onClick={() => {
              setUnfolded(true);
            }}
          >
            <Icon name="chevron-down" size={16} />
            {t("list.showMore", { count: more })}
          </button>
        )}
      </Card>
    </CountedSection>
  );
}

/** One document, the whole row its link: what it is, when it expires and who sees it. */
function DocumentRow({
  document,
  today,
  people,
}: {
  readonly document: DocumentSummary;
  readonly today: string;
  readonly people: People | undefined;
}) {
  const { t, i18n } = useTranslation("documents");
  const state = expiryStateOf(document.expiresOn, today);
  const due = state === "soon" || state === "expired";
  return (
    <Link
      to={documentPath(document.id)}
      className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
    >
      <CategoryTile category={document.category} />
      {/* One line from 768px; below, when it expires and who sees it go under the title. */}
      <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 md:flex-row md:items-center">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="type-body font-semibold wrap-anywhere">{document.title}</span>{" "}
          <span className="type-body-sm text-muted-foreground">
            {t(`categories.${document.category}`)} · {t("fileCount", { count: document.fileCount })}
          </span>
        </span>{" "}
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 type-body-sm text-muted-foreground">
          {due && document.expiresOn !== null ? (
            <ExpiryBadge expiresOn={document.expiresOn} today={today} />
          ) : (
            <span>{expiryText(document.expiresOn, today, t, i18n.language)}</span>
          )}{" "}
          <span className="flex md:w-32 md:justify-end">
            <WhoSees document={document} people={people} />
          </span>
        </span>
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
    </Link>
  );
}
