import { PageHeader, PageLayout } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSections, type SettingsSection } from "./settings-sections.tsx";

interface SettingsLayoutProps {
  readonly current: SettingsSection;
  /** The tab's intro, under the tab bar, so its length never moves the tabs. */
  readonly intro: string;
  /** The tab's Sections. */
  readonly children?: ReactNode;
}

/**
 * The frame of every Settings tab: the one-line title "Settings", the tab bar, then the tab's intro
 * and its content. The title and tab bar are the same on every tab, so switching tabs moves nothing.
 */
export function SettingsLayout({ current, intro, children }: SettingsLayoutProps) {
  const { t } = useTranslation();
  return (
    <PageLayout width="narrow">
      <PageHeader title={t("settings.title")} description={intro}>
        <SettingsSections current={current} />
      </PageHeader>
      {children}
    </PageLayout>
  );
}
