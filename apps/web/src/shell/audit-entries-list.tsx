import type { AuditPage } from "@nothomealone/contracts";
import { Alert, Button, EmptyState } from "@nothomealone/design-system";
import type { InfiniteData, UseInfiniteQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { entriesOf } from "../api/audit-log.ts";
import { AuditTimeline } from "./audit-timeline.tsx";

interface AuditEntriesListProps {
  readonly query: UseInfiniteQueryResult<InfiniteData<AuditPage>>;
  /** What an empty first page says. */
  readonly emptyTitle: string;
  /** What a failed first page says. */
  readonly loadFailed: string;
  readonly memberName: (memberId: string) => string | undefined;
  readonly moduleName: (key: string) => string;
  readonly showPeople?: boolean | undefined;
}

/** The pages of entries loaded so far, newest first, and the button that loads older ones. */
export function AuditEntriesList({
  query,
  emptyTitle,
  loadFailed,
  memberName,
  moduleName,
  showPeople,
}: AuditEntriesListProps) {
  const { t } = useTranslation("accounts");
  if (query.isError && query.data === undefined) return <Alert tone="danger">{loadFailed}</Alert>;
  if (!query.isSuccess) return null;
  const entries = entriesOf(query.data);
  if (entries.length === 0) return <EmptyState icon="scroll-text" title={emptyTitle} />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <AuditTimeline
        entries={entries}
        memberName={memberName}
        moduleName={moduleName}
        showPeople={showPeople}
      />
      {query.isFetchNextPageError ? (
        <Alert tone="danger">{t("audit.loadOlderFailed")}</Alert>
      ) : null}
      {query.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            disabled={query.isFetchingNextPage}
            onClick={() => {
              void query.fetchNextPage();
            }}
          >
            {t("audit.loadOlder")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
