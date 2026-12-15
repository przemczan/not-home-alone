import { Icon, PageHeader, PageLayout } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { RouterButtonLink } from "./router-button-link.tsx";

interface PageMessageProps {
  readonly title: string;
  /** What happened and what to do next. */
  readonly body: string;
}

/** In place of a page that can't be shown: why, what to do next, and the way to the home page. */
export function PageMessage({ title, body }: PageMessageProps) {
  const { t } = useTranslation();
  return (
    <PageLayout width="narrow">
      <PageHeader title={<span className="break-words">{title}</span>} description={body} />
      <div>
        <RouterButtonLink to="/" variant="secondary" iconLeft={<Icon name="house" size={14} />}>
          {t("notFound.backHome")}
        </RouterButtonLink>
      </div>
    </PageLayout>
  );
}
