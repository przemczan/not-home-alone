import type { LiveEvent, ModuleEntry } from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import type { AnyRoute } from "@tanstack/react-router";
import type { ComponentType } from "react";

/**
 * A module's web surface, registered under the module's key (docs/modules/spec.md). The shell
 * opens it at `/<key>`: its navigation entry leads there, and its routes are children of a route
 * at that path, which shows "switched off" or "Not available" instead of them while the member
 * may not use the module.
 */
export interface WebSurface {
  /** The module's key, also its translation namespace. */
  readonly key: string;
  /** The i18n key of its navigation label, in the module's namespace, e.g. `shopping-list:name`. */
  readonly navLabelKey: string;
  /** Its routes, made children of `parent`, the route at `/<key>`. */
  readonly routes: (parent: AnyRoute) => readonly AnyRoute[];
  /** Its card on the Today screen; part 11 fills it in. */
  readonly todayCard?: ComponentType;
  /** Its screen in Settings; the first module with settings fills it in. */
  readonly settingsScreen?: ComponentType;
  /**
   * The module's live event types, each with the queries an event of it makes out of date; the
   * live-updates provider subscribes to them and invalidates those queries, so they refetch. Every
   * key starts with the module's key. The event carries ids only, never what changed, so a screen
   * never patches its data from it.
   */
  readonly liveQueries?: Readonly<Record<string, (event: LiveEvent) => readonly QueryKey[]>>;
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

/** The surfaces the member sees in navigation: their module is on and their permission isn't none. */
export function visibleSurfaces(
  surfaces: readonly WebSurface[],
  modules: readonly ModuleEntry[],
): readonly WebSurface[] {
  return surfaces.filter((surface) => moduleAccess(surface.key, modules) === "open");
}
