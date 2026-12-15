import { PageHeader, PageLayout } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

export function HomePage() {
  const { t } = useTranslation();
  return (
    <PageLayout>
      <PageHeader title={t("home.welcome")} />
    </PageLayout>
  );
}
