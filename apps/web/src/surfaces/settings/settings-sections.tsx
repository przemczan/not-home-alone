import { Tabs } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

const sections = [
  { value: "modules", path: "/settings/modules", labelKey: "settings.sections.modules" },
  { value: "family", path: "/settings/family", labelKey: "settings.sections.family" },
  { value: "files", path: "/settings/files", labelKey: "settings.sections.files" },
  { value: "email", path: "/settings/email", labelKey: "settings.sections.email" },
  { value: "backups", path: "/settings/backups", labelKey: "settings.sections.backups" },
  { value: "updates", path: "/settings/updates", labelKey: "settings.sections.updates" },
  { value: "sign-in", path: "/settings/sign-in", labelKey: "settings.sections.signIn" },
  {
    value: "integrations",
    path: "/settings/integrations",
    labelKey: "settings.sections.integrations",
  },
  { value: "audit-log", path: "/settings/audit-log", labelKey: "settings.sections.auditLog" },
] as const;

export type SettingsSection = (typeof sections)[number]["value"];

/** The tabs under each Settings page's header, which lead from one section to another. */
export function SettingsSections({ current }: { readonly current: SettingsSection }) {
  const { t } = useTranslation();
  return (
    <Tabs
      aria-label={t("settings.sections.label")}
      value={current}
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
  );
}
