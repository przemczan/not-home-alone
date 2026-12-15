import type { IconName } from "@nothomealone/design-system";
import { surfacePath, type UnreadCountQuery, type WebSurface } from "./surfaces.ts";

/** A place the navigation leads to: Today, a module, Members or Settings. */
export interface Destination {
  /** Unique among the destinations: a module's key, or `today`, `members`, `settings`. */
  readonly id: string;
  /** Where it leads. */
  readonly path: string;
  /** The i18n key of its label. */
  readonly labelKey: string;
  readonly icon: IconName;
  /** The badge slot: the query of the member's unread count there, if the module counts any. */
  readonly unreadCount?: UnreadCountQuery | undefined;
}

/** Where each destination shows (docs/design-system/spec.md › Navigation, decision 0008). */
export interface Navigation {
  /** The phone's bottom bar, More aside: Today and the modules that fit. */
  readonly bottomBar: readonly Destination[];
  /** The More sheet's entries; empty when there is no More tab. */
  readonly moreSheet: readonly Destination[];
  /** Whether Settings opens from the avatar menu, as it does when there is no More sheet. */
  readonly settingsInAccountMenu: boolean;
  /** The side bar from 768px: every destination. */
  readonly sideBar: readonly Destination[];
}

/** The bottom bar holds Today and this many modules at most; past it, More takes the last place. */
const MODULES_IN_A_FULL_BAR = 4;
/** With More in the bar, the modules that still fit beside Today and More. */
const MODULES_BESIDE_MORE = 3;

export const todayDestination: Destination = {
  id: "today",
  path: "/",
  labelKey: "nav.today",
  icon: "house",
};

export const membersDestination: Destination = {
  id: "members",
  path: "/members",
  labelKey: "nav.members",
  icon: "users",
};

/** Settings opens at Modules; its tabs lead on to Files, Sign-in and Audit log. Admins only. */
export const settingsDestination: Destination = {
  id: "settings",
  path: "/settings/modules",
  labelKey: "nav.settings",
  icon: "settings",
};

/** A module's place in the navigation, and its link card on Today. */
export function moduleDestination(surface: WebSurface): Destination {
  return {
    id: surface.key,
    path: surfacePath(surface),
    labelKey: surface.navLabelKey,
    icon: surface.navIcon,
    unreadCount: surface.unreadCount,
  };
}

/**
 * Lays out the navigation for the member. `visible` are the surfaces they see, in navigation
 * order (`visibleSurfaces` leaves out the modules switched off and those they have none on).
 */
export function navigationFor(visible: readonly WebSurface[], isAdmin: boolean): Navigation {
  const modules = visible.map(moduleDestination);
  const settings = isAdmin ? [settingsDestination] : [];
  const sideBar = [todayDestination, ...modules, membersDestination, ...settings];

  if (modules.length <= MODULES_IN_A_FULL_BAR) {
    return {
      bottomBar: [todayDestination, ...modules],
      moreSheet: [],
      settingsInAccountMenu: isAdmin,
      sideBar,
    };
  }
  return {
    bottomBar: [todayDestination, ...modules.slice(0, MODULES_BESIDE_MORE)],
    moreSheet: [...modules.slice(MODULES_BESIDE_MORE), ...settings],
    settingsInAccountMenu: false,
    sideBar,
  };
}

/** The first segment of a path: `/shopping-list/42` is `shopping-list`, `/` is empty. */
function section(path: string): string {
  return path.split("/")[1] ?? "";
}

/** The destination the page at `pathname` belongs to, if any. */
export function activeDestination(
  destinations: readonly Destination[],
  pathname: string,
): Destination | undefined {
  const current = section(pathname);
  return destinations.find((destination) => section(destination.path) === current);
}
