import {
  Card,
  EmptyState,
  Icon,
  PageHeader,
  PageLayout,
  type IconName,
} from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RouterButtonLink } from "./router-button-link.tsx";

interface PageMessageProps {
  /** The page's name, its h1 in the usual place: "Page not found". */
  readonly title: string;
  readonly icon: IconName;
  /** Why it can't be shown, in a few words: "There is no such page". */
  readonly heading: string;
  /** What to do next, in one sentence. */
  readonly body: string;
  /** A primary action before "Go to Today", such as "Open Modules" for an admin. */
  readonly action?: ReactNode;
}

/**
 * In place of a page that can't be shown (404, Not available, Switched off): the page's name as
 * its header, so the h1 is where every page has it, then a card saying why, what to do next and
 * the way back to Today.
 */
export function PageMessage({ title, icon, heading, body, action }: PageMessageProps) {
  const { t } = useTranslation();
  return (
    <PageLayout width="narrow">
      <PageHeader title={title} />
      <Card padding="none">
        <EmptyState
          icon={icon}
          title={heading}
          description={body}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {action}
              <RouterButtonLink
                to="/"
                variant="secondary"
                iconLeft={<Icon name="house" size={14} />}
              >
                {t("notFound.backHome")}
              </RouterButtonLink>
            </div>
          }
        />
      </Card>
    </PageLayout>
  );
}
