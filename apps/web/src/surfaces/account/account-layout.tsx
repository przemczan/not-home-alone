import { PageHeader, PageLayout, Tabs } from "@nothomealone/design-system";
import { Link, Outlet, useChildMatches } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

// The avatar menu's entries lead to the same tabs, under the same names (shell/account-menu.tsx).
const sections = [
  {
    value: "profile",
    path: "/account/profile",
    labelKey: "accountMenu.profile",
    introKey: "accounts:profile.intro",
  },
  {
    value: "sign-in-methods",
    path: "/account/sign-in-methods",
    labelKey: "accountMenu.signInMethods",
    introKey: "accounts:signInMethods.intro",
  },
  {
    value: "notifications",
    path: "/account/notifications",
    labelKey: "accountMenu.notifications",
    introKey: "notifications:settings.intro",
  },
  {
    value: "sign-ins",
    path: "/account/sign-ins",
    labelKey: "accountMenu.signIns",
    introKey: "accounts:signInHistory.intro",
  },
  {
    value: "sessions",
    path: "/account/sessions",
    labelKey: "accountMenu.sessions",
    introKey: "accounts:sessions.intro",
  },
  {
    value: "assistants",
    path: "/account/assistants",
    labelKey: "accountMenu.assistants",
    introKey: "accounts:assistants.intro",
  },
] as const;

/**
 * The layout route of the Account tabs: the one-line title "Account", the tab bar, the open tab's
 * intro, then its page. As in Settings, the frame stays mounted from tab to tab.
 */
export function AccountLayout(): ReactNode {
  const { t } = useTranslation(["common", "accounts", "notifications"]);
  const openPath = useChildMatches({
    select: (matches): string | undefined => matches[0]?.fullPath,
  });
  const current = sections.find((section) => section.path === openPath);
  return (
    <PageLayout>
      <PageHeader
        title={t("account.title")}
        description={current === undefined ? undefined : t(current.introKey)}
      >
        <Tabs
          aria-label={t("account.sectionsLabel")}
          moreLabel={t("tabs.more")}
          value={current?.value}
          tabs={sections.map((section) => ({
            value: section.value,
            label: t(section.labelKey),
            href: section.path,
          }))}
          renderLink={({ href, children, ...rest }) => {
            // Back from the plain href to the section's path, so the router still checks the link.
            const section = sections.find((candidate) => candidate.path === href);
            return section === undefined ? null : (
              <Link to={section.path} {...rest}>
                {children}
              </Link>
            );
          }}
        />
      </PageHeader>
      <Outlet />
    </PageLayout>
  );
}
