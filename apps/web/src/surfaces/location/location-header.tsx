import { Icon, PageHeader, Tabs } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { locationSettingsPath, mapPath, placesPath, remindersPath, sharingPath } from "./paths.ts";

/** The Location tabs: the family map, its places, the member's own reminders and "Your location". */
export type LocationTab = "map" | "places" | "reminders" | "sharing";

/**
 * Location's page header: its title, the tabs, the page's own actions, and for an admin a way to
 * the family's Location settings.
 */
export function LocationHeader({
  current,
  actions,
}: {
  readonly current: LocationTab;
  readonly actions?: ReactNode;
}) {
  const { t } = useTranslation("location");
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  return (
    <PageHeader
      title={t("name")}
      actions={
        admin || actions !== undefined ? (
          <>
            {actions}
            {admin && (
              <RouterIconButtonLink
                to={locationSettingsPath}
                icon={<Icon name="settings" size={20} />}
                label={t("settings.open")}
                variant="ghost"
              />
            )}
          </>
        ) : undefined
      }
    >
      <Tabs
        aria-label={t("name")}
        moreLabel={t("tabs.more", { ns: "common" })}
        value={current}
        tabs={[
          { value: "map", href: mapPath, label: t("tabs.map") },
          { value: "places", href: placesPath, label: t("tabs.places") },
          { value: "reminders", href: remindersPath, label: t("tabs.reminders") },
          { value: "sharing", href: sharingPath, label: t("yourLocation.title") },
        ]}
        renderLink={({ href, children, ...rest }) => (
          <Link to={href} activeOptions={{ exact: true }} {...rest}>
            {children}
          </Link>
        )}
      />
    </PageHeader>
  );
}
