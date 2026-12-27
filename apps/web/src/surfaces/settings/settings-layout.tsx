import { PageHeader, PageLayout, Tabs } from "@nothomealone/design-system";
import { Link, Outlet, useChildMatches } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AdminGate } from "../../shell/admin-gate.tsx";

const sections = [
  { value: "modules", path: "/settings/modules", key: "modules" },
  { value: "family", path: "/settings/family", key: "family" },
  { value: "files", path: "/settings/files", key: "files" },
  { value: "email", path: "/settings/email", key: "email" },
  { value: "backups", path: "/settings/backups", key: "backups" },
  { value: "updates", path: "/settings/updates", key: "updates" },
  { value: "sign-in", path: "/settings/sign-in", key: "signIn" },
  { value: "integrations", path: "/settings/integrations", key: "integrations" },
  { value: "audit-log", path: "/settings/audit-log", key: "auditLog" },
] as const;

/**
 * The layout route of the Settings tabs, for an admin: the one-line title "Settings", the tab bar,
 * the open tab's intro, then its page. The frame stays mounted from tab to tab, so switching moves
 * nothing above the intro and keeps focus in the tab bar.
 */
export function SettingsLayout(): ReactNode {
  return (
    <AdminGate>
      <SettingsFrame />
    </AdminGate>
  );
}

function SettingsFrame() {
  const { t } = useTranslation();
  const openPath = useChildMatches({
    select: (matches): string | undefined => matches[0]?.fullPath,
  });
  const current = sections.find((section) => section.path === openPath);
  return (
    <PageLayout>
      <PageHeader
        title={t("settings.title")}
        description={current === undefined ? undefined : t(`settings.${current.key}.intro`)}
      >
        <Tabs
          aria-label={t("settings.sections.label")}
          moreLabel={t("tabs.more")}
          value={current?.value}
          tabs={sections.map((section) => ({
            value: section.value,
            label: t(`settings.sections.${section.key}`),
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
