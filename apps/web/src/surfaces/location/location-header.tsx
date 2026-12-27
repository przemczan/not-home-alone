import { Icon, PageHeader, Tabs } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { locationSettingsPath, mapPath, placesPath, sharingPath } from "./paths.ts";

/** The Location tabs: the family map, the family's places and the member's own sharing. */
export type LocationTab = "map" | "places" | "sharing";

/**
 * Location's page header: its title, the Map, Places and Sharing tabs, and for an admin a way to
 * the family's Location settings.
 */
export function LocationHeader({ current }: { readonly current: LocationTab }) {
  const { t } = useTranslation("location");
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  return (
    <PageHeader
      title={t("name")}
      actions={
        admin ? (
          <RouterIconButtonLink
            to={locationSettingsPath}
            icon={<Icon name="settings" size={20} />}
            label={t("settings.open")}
            variant="ghost"
          />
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
          { value: "sharing", href: sharingPath, label: t("tabs.sharing") },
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
