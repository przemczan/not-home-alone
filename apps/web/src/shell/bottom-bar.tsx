import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoreSheet } from "./more-sheet.tsx";
import { NavTabContent, navTabClassName } from "./nav-tab.tsx";
import { activeDestination, type Destination, type Navigation } from "./navigation.ts";
import { UnreadBadge, type UnreadCounts } from "./unread-counts.tsx";

interface BottomBarProps {
  readonly navigation: Navigation;
  readonly unreadCounts: UnreadCounts;
}

/** The phone's main navigation, fixed above the bottom safe area: Today, the modules, and More. */
export function BottomBar({ navigation, unreadCounts }: BottomBarProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // Open on the page it was opened on only, so any navigation closes it, Back included.
  const [moreOpenOn, setMoreOpenOn] = useState<string | undefined>();
  const moreOpen = moreOpenOn === pathname;
  const active = activeDestination([...navigation.bottomBar, ...navigation.moreSheet], pathname);
  const moreActive = active !== undefined && navigation.moreSheet.includes(active);

  return (
    <nav
      aria-label={t("nav.label")}
      className="fixed inset-x-0 bottom-0 z-sticky border-0 border-t border-solid border-border bg-surface pr-safe pb-safe pl-safe"
    >
      <ul className="m-0 flex h-bottom-bar list-none p-0">
        {navigation.bottomBar.map((destination) => (
          <li key={destination.id} className="min-w-0 flex-1">
            <BottomBarLink
              destination={destination}
              active={destination === active}
              unreadCount={unreadCounts.get(destination.id)}
            />
          </li>
        ))}
        {navigation.moreSheet.length > 0 && (
          <li className="min-w-0 flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className={navTabClassName(moreActive)}
              onClick={() => {
                setMoreOpenOn(pathname);
              }}
            >
              <NavTabContent icon="more-horizontal" label={t("nav.more")} />
            </button>
          </li>
        )}
      </ul>
      {navigation.moreSheet.length > 0 && (
        <MoreSheet
          open={moreOpen}
          entries={navigation.moreSheet}
          active={active}
          unreadCounts={unreadCounts}
          onClose={() => {
            setMoreOpenOn(undefined);
          }}
        />
      )}
    </nav>
  );
}

interface BottomBarLinkProps {
  readonly destination: Destination;
  readonly active: boolean;
  readonly unreadCount: number | undefined;
}

function BottomBarLink({ destination, active, unreadCount }: BottomBarLinkProps) {
  const { t } = useTranslation();
  return (
    <Link
      to={destination.path}
      // The shell decides what is active (navigation.ts); the router only marks an exact match.
      activeOptions={{ exact: true }}
      activeProps={{}}
      aria-current={active ? "page" : undefined}
      className={navTabClassName(active)}
    >
      <NavTabContent
        icon={destination.icon}
        label={t(destination.labelKey)}
        badge={<UnreadBadge count={unreadCount} />}
      />
    </Link>
  );
}
