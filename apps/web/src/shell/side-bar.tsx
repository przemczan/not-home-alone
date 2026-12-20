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
  /** The family's name, or "NotHomeAlone" without one. */
  readonly familyName: string | undefined;
  readonly account: MemberAccount;
  /** Its destinations, in order. */
  readonly destinations: readonly Destination[];
  /** The destinations its avatar menu leads to besides the member's own pages. */
  readonly accountMenuDestinations: readonly Destination[];
  readonly unreadCounts: UnreadCounts;
}

/**
 * The frame's side from 768px, where there is no top bar: the mark, the family name and the bell
 * on top, the destinations, and the member's avatar menu at the foot (spec.md › Header).
 */
export function SideBar({
  familyName,
  account,
  destinations,
  accountMenuDestinations,
  unreadCounts,
}: SideBarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const items = destinations.map((destination): SidebarItem => {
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
  });

  const active = activeDestination(destinations, pathname);

  return (
    <Sidebar
      header={
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <FamilyLink familyName={familyName} />
          <NotificationsBell />
        </div>
      }
      footer={
        <AccountMenu account={account} trigger="row" destinations={accountMenuDestinations} />
      }
      label={t("nav.label")}
      sections={[{ items }]}
      {...(active === undefined ? {} : { activeId: active.id })}
      onSelect={(id, event) => {
        const destination = destinations.find((candidate) => candidate.id === id);
        if (destination === undefined || !isPlainClick(event)) return;
        // The router navigates, so the page doesn't load again.
        event.preventDefault();
        void navigate({ to: destination.path });
      }}
      className="h-full pt-safe pl-safe"
    />
  );
}
