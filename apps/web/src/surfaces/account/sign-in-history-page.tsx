import { Card } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useOwnSignIns } from "../../api/audit-log.ts";
import { AuditEntriesList } from "../../shell/audit-entries-list.tsx";
import { AccountLayout } from "./account-layout.tsx";

/**
 * Account › Sign-in history: the member's own sign-ins, failed sign-ins and sign-outs, one card of
 * rows grouped by day.
 */
export function SignInHistoryPage() {
  const { t } = useTranslation("accounts");
  const signIns = useOwnSignIns();
  return (
    <AccountLayout current="sign-ins" intro={t("signInHistory.intro")}>
      <Card padding="none">
        <AuditEntriesList
          query={signIns}
          emptyTitle={t("signInHistory.empty")}
          emptyDescription={t("signInHistory.emptyBody")}
          loadFailed={t("signInHistory.loadFailed")}
          // Every entry is the member's own, so who did it isn't shown.
          memberName={() => undefined}
          moduleName={(key) => key}
          showPeople={false}
        />
      </Card>
    </AccountLayout>
  );
}
