import { Sidebar, type SidebarItem } from "@nothomealone/design-system";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { activeDestination, type Destination } from "./navigation.ts";
import { isPlainClick } from "./plain-click.ts";
import type { UnreadCounts } from "./unread-counts.tsx";

interface SideBarProps {
  /** Every destination, in order. */
  readonly destinations: readonly Destination[];
  readonly unreadCounts: UnreadCounts;
}

/** The main navigation from 768px: every destination, in the package's Sidebar. */
export function SideBar({ destinations, unreadCounts }: SideBarProps) {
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
      ...(count === undefined ? {} : { badge: count }),
    };
  });

  const active = activeDestination(destinations, pathname);

  return (
    <Sidebar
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
      className="h-full"
    />
  );
}
