import { useTranslation } from "react-i18next";
import { PageMessage } from "./page-message.tsx";

export function NotFound() {
  const { t } = useTranslation();
  return (
    <PageMessage
      title={t("notFound.title")}
      icon="search-x"
      heading={t("notFound.heading")}
      body={t("notFound.body")}
    />
  );
}
