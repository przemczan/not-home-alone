import type { AuditPage } from "@nothomealone/contracts";
import { Alert, Button, EmptyState, ErrorState, LoadingState } from "@nothomealone/design-system";
import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { entriesOf } from "../api/audit-log.ts";
import { AuditRows } from "./audit-timeline.tsx";

interface AuditEntriesListProps {
  readonly query: UseInfiniteQueryResult<InfiniteData<AuditPage>>;
  /** What an empty first page says. */
  readonly emptyTitle: string;
  /** A line under it, on what will show. */
  readonly emptyDescription?: string | undefined;
  /** What a failed first page says. */
  readonly loadFailed: string;
  readonly memberName: (memberId: string) => string | undefined;
  readonly moduleName: (key: string) => string;
  readonly showPeople?: boolean | undefined;
}

/**
 * The inside of a list card (`Card padding="none"`): the pages of entries loaded so far, newest
 * first and grouped by day, and "Load older events" in its foot. While the first page loads it
 * shows skeletons, and its error or emptiness in the same place, so nothing jumps.
 */
export function AuditEntriesList({
  query,
  emptyTitle,
  emptyDescription,
  loadFailed,
  memberName,
  moduleName,
  showPeople,
}: AuditEntriesListProps) {
  const { t } = useTranslation("accounts");
  if (query.isError && query.data === undefined) {
    return (
      <ErrorState
        title={loadFailed}
        retryLabel={t("states.tryAgain")}
        retrying={query.isFetching}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  if (!query.isSuccess) {
    return <LoadingState label={t("states.loading")} rows={4} slowMessage={t("states.slow")} />;
  }
  const entries = entriesOf(query.data);
  if (entries.length === 0) {
    return <EmptyState icon="scroll-text" title={emptyTitle} description={emptyDescription} />;
  }
  const more = query.hasNextPage || query.isFetchNextPageError;
  return (
    <>
      <AuditRows
        entries={entries}
        memberName={memberName}
        moduleName={moduleName}
        showPeople={showPeople}
      />
      {more ? (
        <div className="flex min-w-0 flex-col items-center gap-3 border-t border-solid border-border px-4 py-3">
          {query.isFetchNextPageError ? (
            <Alert tone="danger" className="self-stretch">
              {t("audit.loadOlderFailed")}
            </Alert>
          ) : null}
          {query.hasNextPage ? (
            <Button
              variant="ghost"
              loading={query.isFetchingNextPage}
              onClick={() => {
                void query.fetchNextPage();
              }}
            >
              {t("audit.loadOlder")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
