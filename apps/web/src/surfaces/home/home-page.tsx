import { PageHeader } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

export function HomePage() {
  const { t } = useTranslation();
  return <PageHeader title={t("home.welcome")} />;
}
