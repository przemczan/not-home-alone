import { PageHeader, PageLayout } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useOwnSignIns } from "../../api/audit-log.ts";
import { AuditEntriesList } from "../../shell/audit-entries-list.tsx";

/** Account › Sign-in history: the member's own sign-ins, failed sign-ins and sign-outs. */
export function SignInHistoryPage() {
  const { t } = useTranslation("accounts");
  const signIns = useOwnSignIns();
  return (
    <PageLayout width="narrow">
      <PageHeader title={t("signInHistory.title")} description={t("signInHistory.intro")} />
      <AuditEntriesList
        query={signIns}
        emptyTitle={t("signInHistory.empty")}
        loadFailed={t("signInHistory.loadFailed")}
        // Every entry is the member's own, so who did it isn't shown.
        memberName={() => undefined}
        moduleName={(key) => key}
        showPeople={false}
      />
    </PageLayout>
  );
}
