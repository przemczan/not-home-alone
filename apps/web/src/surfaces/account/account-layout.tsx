import { PageHeader, PageLayout, Tabs } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

// The avatar menu's entries lead to the same tabs, under the same names (shell/account-menu.tsx).
const sections = [
  { value: "profile", path: "/account/profile", labelKey: "accountMenu.profile" },
  {
    value: "sign-in-methods",
    path: "/account/sign-in-methods",
    labelKey: "accountMenu.signInMethods",
  },
  {
    value: "notifications",
    path: "/account/notifications",
    labelKey: "accountMenu.notifications",
  },
  { value: "sign-ins", path: "/account/sign-ins", labelKey: "accountMenu.signIns" },
  { value: "sessions", path: "/account/sessions", labelKey: "accountMenu.sessions" },
  { value: "assistants", path: "/account/assistants", labelKey: "accountMenu.assistants" },
] as const;

type AccountSection = (typeof sections)[number]["value"];

interface AccountLayoutProps {
  readonly current: AccountSection;
  /** The tab's intro, under the tab bar, so its length never moves the tabs. */
  readonly intro: string;
  /** The tab's cards and Sections. */
  readonly children?: ReactNode;
}

/**
 * The frame of every Account tab: the one-line title "Account", the tab bar, then the tab's intro
 * and its content. As in Settings, the title and tabs are the same on every tab, so moving between
 * them moves nothing; each tab keeps its own route.
 */
export function AccountLayout({ current, intro, children }: AccountLayoutProps) {
  const { t } = useTranslation();
  return (
    <PageLayout>
      <PageHeader title={t("account.title")} description={intro}>
        <Tabs
          aria-label={t("account.sectionsLabel")}
          value={current}
          tabs={sections.map((section) => ({
            value: section.value,
            label: t(section.labelKey),
            href: section.path,
          }))}
          renderLink={({ href, children: label, ...rest }) => {
            // Back from the plain href to the section's path, so the router still checks the link.
            const section = sections.find((candidate) => candidate.path === href);
            return section === undefined ? null : (
              <Link to={section.path} {...rest}>
                {label}
              </Link>
            );
          }}
        />
      </PageHeader>
      {children}
    </PageLayout>
  );
}
