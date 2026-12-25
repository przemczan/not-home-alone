import { Sidebar, type SidebarItem } from "@nothomealone/design-system";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AccountMenu, type MemberAccount } from "./account-menu.tsx";
import { FamilyLink } from "./app-header.tsx";
import { activeDestination, type Destination } from "./navigation.ts";
import { NotificationsBell } from "./notifications-bell.tsx";
import { isPlainClick } from "./plain-click.ts";
import { shownCount } from "./shown-count.ts";
import type { UnreadCounts } from "./unread-counts.tsx";

interface SideBarProps {
  /** The family's name; the full logo shows without one. */
  readonly familyName: string | undefined;
  readonly account: MemberAccount;
  /** Its destinations, in order. */
  readonly destinations: readonly Destination[];
  /** The destinations kept at its bottom, just above the avatar menu. */
  readonly bottomDestinations: readonly Destination[];
  readonly unreadCounts: UnreadCounts;
}

/**
 * The frame's side from 768px, where there is no top bar: the family link and the bell on top,
 * the destinations, those kept at the bottom, and the member's avatar menu at the foot
 * (spec.md › Header).
 */
export function SideBar({
  familyName,
  account,
  destinations,
  bottomDestinations,
  unreadCounts,
}: SideBarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const sidebarItem = (destination: Destination): SidebarItem => {
    const count = unreadCounts.get(destination.id);
    return {
      id: destination.id,
      label: t(destination.labelKey),
      icon: destination.icon,
      href: destination.path,
      // "99+" above 99, as the bottom bar's badge; screen readers hear the whole count.
      ...(count === undefined
        ? {}
        : {
            badge: (
              <>
                <span aria-hidden="true">{shownCount(count)}</span>
                <span className="sr-only">{t("nav.unread", { count })}</span>
              </>
            ),
          }),
    };
  };

  const allDestinations = [...destinations, ...bottomDestinations];
  const active = activeDestination(allDestinations, pathname);

  return (
    <Sidebar
      header={
        // The bell's touch target reaches into the padding, which leaves the full logo its 24px height.
        <div className="-mr-2 flex min-w-0 flex-1 items-center gap-1">
          <FamilyLink familyName={familyName} />
          <NotificationsBell />
        </div>
      }
      footer={<AccountMenu account={account} trigger="row" />}
      label={t("nav.label")}
      sections={[{ items: destinations.map(sidebarItem) }]}
      bottomItems={bottomDestinations.map(sidebarItem)}
      {...(active === undefined ? {} : { activeId: active.id })}
      onSelect={(id, event) => {
        const destination = allDestinations.find((candidate) => candidate.id === id);
        if (destination === undefined || !isPlainClick(event)) return;
        // The router navigates, so the page doesn't load again.
        event.preventDefault();
        void navigate({ to: destination.path });
      }}
      className="h-full pt-safe pl-safe"
    />
  );
}
