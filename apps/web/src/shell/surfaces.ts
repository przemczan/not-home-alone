import type { LiveEvent, ModuleEntry, Permission, StoredLink } from "@nothomealone/contracts";
import type { IconName } from "@nothomealone/design-system";
import type { QueryKey } from "@tanstack/react-query";
import type { AnyRoute, HistoryState } from "@tanstack/react-router";
import type { ComponentType } from "react";

/**
 * A module's web surface, registered under the module's key (docs/modules/spec.md). The shell
 * opens it at `/<key>`: its navigation entry leads there, and its routes are children of a route
 * at that path, which shows "switched off" or "Not available" instead of them while the member
 * may not use the module. A module with no web surface yet shows nowhere in the navigation.
 */
export interface WebSurface {
  /** The module's key, also its translation namespace. */
  readonly key: string;
  /** The i18n key of its navigation label, in the module's namespace, e.g. `shopping-list:name`. */
  readonly navLabelKey: string;
  /** The icon of its navigation entry, in the bottom bar, the More sheet and the side bar. */
  readonly navIcon: IconName;
  /**
   * The i18n key of one line about the module, under its name on its link card on Today, such as
   * `shopping-list:summary`; the card shows the name alone without it.
   */
  readonly summaryKey?: string;
  /**
   * The badge slot of its navigation entry: the query of the member's unread count there. The
   * shell reads every surface's with one `useQueries`; a count of 0 shows no badge.
   */
  readonly unreadCount?: UnreadCountQuery;
  /** Its routes, made children of `parent`, the route at `/<key>`. */
  readonly routes: (parent: AnyRoute) => readonly AnyRoute[];
  /**
   * Its card on Today (docs/modules/spec.md#today-cards), in its own folder, framed by the shell's
   * `TodayCardFrame`. Today shows it while the module is on and the member's permission isn't none,
   * in the navigation's order; a module without one keeps its link card. It reads only its own
   * module's queries, through the same route gate as its pages, so it adds no access rule, and its
   * `liveQueries` keep it current. The server declares what it reads in its `todayCards`.
   */
  readonly todayCard?: ComponentType<TodayCardProps>;
  /** Its screen in Settings; the first module with settings fills it in. */
  readonly settingsScreen?: ComponentType;
  /**
   * Its own notification settings: Account › Notifications renders it at the top of the module's
   * card, above its types. The platform's card hosts the slot but owns none of its rules.
   */
  readonly notificationSettings?: ComponentType;
  /**
   * The module's live event types, each with the queries an event of it makes out of date; the
   * live-updates provider subscribes to them and invalidates those queries, so they refetch. Every
   * key starts with the module's key. The event carries ids only, never what changed, so a screen
   * never patches its data from it.
   */
  readonly liveQueries?: Readonly<Record<string, (event: LiveEvent) => readonly QueryKey[]>>;
  /**
   * Of the types in `liveQueries`, those whose event says something is gone for good, each with
   * the queries of it: the provider drops those no screen shows, so none opens later on a stale
   * copy. A screen showing one refetches it through `liveQueries` and finds it gone itself.
   */
  readonly liveRemovedQueries?: Readonly<Record<string, (event: LiveEvent) => readonly QueryKey[]>>;
  /**
   * The module's live event types that change no query, each with what to do with an event of it,
   * such as showing who is typing; the provider subscribes to them too and calls the handler after
   * any invalidation `liveQueries` asks for. Every key starts with the module's key.
   */
  readonly liveHandlers?: Readonly<Record<string, (event: LiveEvent) => void>>;
  /**
   * Forgets what its `liveHandlers` kept outside the queries: the provider calls it when the live
   * updates stop, as the member signs out or their session ends, so nothing of theirs outlives it.
   */
  readonly liveReset?: () => void;
  /**
   * An action the module offers on other modules' items, such as chat's Send to chat
   * (docs/modules/decisions/0018-item-actions-through-the-shell.md). The shell puts it in an
   * item's menu while this module is open to the member with `needs`, never on the module's own
   * items, nor on a private one unless it takes them, so the item's module never imports this one.
   */
  readonly itemAction?: ItemActionSlot;
  /**
   * A picker of places the module offers other modules' forms, such as Location's family places
   * for a Calendar event's place (docs/modules/decisions/0019-slots-offered-through-the-shell-and-
   * the-platform.md). The shell gives it to a form while this module is open to the member with
   * `needs`, so the form's module never imports this one.
   */
  readonly placePicker?: PlacePickerSlot;
  /**
   * The new event form the module offers other modules, such as Calendar's for a date the family
   * chose in a chat poll (docs/modules/decisions/0020-new-event-through-the-shell.md). The shell
   * gives it while this module is open to the member with `needs`, and the module using it
   * navigates to its target, so it never imports this one.
   */
  readonly newEvent?: NewEventSlot;
}

/** What the Today page gives a module's card: the module as its navigation entry shows it. */
export interface TodayCardProps {
  readonly module: TodayCardModule;
}

/** A module as its Today card's header shows it, linking to it. */
export interface TodayCardModule {
  readonly path: string;
  readonly icon: IconName;
}

/** An action a module offers on other modules' items, which the shell routes to their menus. */
export interface ItemActionSlot {
  /** The i18n key of the menu item's name, in the offering module's namespace. */
  readonly labelKey: string;
  readonly icon: IconName;
  /** The member's permission on the offering module the action needs. */
  readonly needs: Exclude<Permission, "none">;
  /**
   * Whether the action is offered on private items too: only one that shows the item to nobody
   * else may take them. Left out, it isn't.
   */
  readonly takesPrivateItems?: boolean;
  /** Opened by the menu item, mounted only while open; it closes itself through `onClose`. */
  readonly Dialog: ComponentType<ItemActionDialogProps>;
}

/** What the item's module tells an item action's dialog about the item. */
export interface ItemActionDialogProps {
  readonly link: StoredLink;
  /** The item's title, as its own page shows it. */
  readonly title: string;
  /** Text to start with, such as a repeating event's opened occurrence; the member may change it. */
  readonly suggestedText?: string;
  readonly onClose: () => void;
}

/** A picker of places a module offers other modules' forms, which the shell routes to them. */
export interface PlacePickerSlot {
  /** The member's permission on the offering module the picker needs. */
  readonly needs: Exclude<Permission, "none">;
  /** The picker, rendered in the form in place of the place's text field while a place is picked. */
  readonly Picker: ComponentType<PlacePickerProps>;
}

/** What a form tells a place picker: the place picked now, and where to give a new one. */
export interface PlacePickerProps {
  /** The place picked now, as a link to it; null for none. */
  readonly value: StoredLink | null;
  /** Called with the place picked, or null once the member clears it. */
  readonly onChange: (value: StoredLink | null) => void;
  /** The form field's id, for its label. */
  readonly id?: string;
  readonly disabled?: boolean;
}

/** A new event form a module offers other modules, which the shell routes to them. */
export interface NewEventSlot {
  /** The i18n key of the action that opens it, in the offering module's namespace. */
  readonly labelKey: string;
  readonly icon: IconName;
  /** The member's permission on the offering module the form needs. */
  readonly needs: "edit";
  /** Where the form opens filled in; nothing is made until the member saves it there. */
  readonly target: (event: NewEventPrefill) => NewEventTarget;
}

/** What the new event form starts with. */
export interface NewEventPrefill {
  readonly title: string;
  /** On the family's clock: `YYYY-MM-DD` for all day, or `YYYY-MM-DDTHH:mm`. */
  readonly start: string;
}

/**
 * Where to navigate, passed to the router unchanged. The title goes in `state`, never in `href`:
 * an address reaches the server's request log on a reload, and the title may be private.
 */
export interface NewEventTarget {
  readonly href: string;
  readonly state: HistoryState;
}

/** The query of a module's unread count, which its live queries keep up to date. */
export interface UnreadCountQuery {
  readonly queryKey: QueryKey;
  readonly queryFn: () => Promise<number>;
}

/** Where a surface opens, and where its navigation entry leads. */
export function surfacePath(surface: WebSurface): string {
  return `/${surface.key}`;
}

/** Whether the member may open a module, or why not. */
export type ModuleAccess = "open" | "switched-off" | "not-available";

/** A module the server doesn't list, or one the member has none on, is not available to them. */
export function moduleAccess(key: string, modules: readonly ModuleEntry[]): ModuleAccess {
  const module = modules.find((entry) => entry.key === key);
  // None hides the module as if it didn't exist, so it says nothing of the switch (0009).
  if (module === undefined || module.permission === "none") return "not-available";
  return module.on ? "open" : "switched-off";
}

const permissionRank: Readonly<Record<Permission, number>> = { none: 0, view: 1, edit: 2 };

/**
 * Whether the module is open to the member with at least `needs`, as a slot it offers other
 * modules asks (modules 0008 and 0016).
 */
export function moduleOpenWith(
  key: string,
  needs: Permission,
  modules: readonly ModuleEntry[],
): boolean {
  if (moduleAccess(key, modules) !== "open") return false;
  const permission = modules.find((entry) => entry.key === key)?.permission ?? "none";
  return permissionRank[permission] >= permissionRank[needs];
}

/** The surfaces the member sees in navigation: their module is on and their permission isn't none. */
export function visibleSurfaces(
  surfaces: readonly WebSurface[],
  modules: readonly ModuleEntry[],
): readonly WebSurface[] {
  return surfaces.filter((surface) => moduleAccess(surface.key, modules) === "open");
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The title a new event form opened through `WebSurface.newEvent` starts with. */
    readonly newEventTitle?: string;
  }
  interface StaticDataRouteOption {
    /**
     * Under 768px the page takes the whole screen, without the app bar and the bottom bar, and
     * scrolls its own parts, as a chat conversation with its own header and back arrow does.
     */
    readonly fullScreenOnPhone?: boolean;
    /**
     * Under 768px the page's own footer takes the bottom bar's place, as a full-page form's
     * actions do while something new is made; the page pads the safe area itself.
     */
    readonly ownFooterOnPhone?: boolean;
  }
}
