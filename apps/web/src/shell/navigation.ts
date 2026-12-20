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
  /** The More sheet's entries: the modules past the bar, Members, and Settings for an admin. */
  readonly moreSheet: readonly Destination[];
  /** The side bar from 768px: Today, the modules and Members. */
  readonly sideBar: readonly Destination[];
  /** The side bar's avatar menu, between the theme and Sign out: Settings for an admin. */
  readonly sideBarAccountMenu: readonly Destination[];
}

/** The modules that fit in the bottom bar beside Today and More. */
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
 * Members, and Settings for an admin, are always in the More sheet, so the phone always has More.
 * From 768px Settings is in the avatar menu at the side bar's foot instead.
 */
export function navigationFor(visible: readonly WebSurface[], isAdmin: boolean): Navigation {
  const modules = visible.map(moduleDestination);
  const settings = isAdmin ? [settingsDestination] : [];
  return {
    bottomBar: [todayDestination, ...modules.slice(0, MODULES_BESIDE_MORE)],
    moreSheet: [...modules.slice(MODULES_BESIDE_MORE), membersDestination, ...settings],
    sideBar: [todayDestination, ...modules, membersDestination],
    sideBarAccountMenu: settings,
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
