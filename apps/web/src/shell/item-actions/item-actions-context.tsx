import { createContext, use, type ReactNode } from "react";
import type { WebSurface } from "../surfaces.ts";

const SurfacesContext = createContext<readonly WebSurface[]>([]);

/**
 * Gives the item menus and forms below it the modules' web surfaces, whose item actions and place
 * pickers they offer. Without it, as in a screen rendered alone, none is offered.
 */
export function ItemActionsProvider({
  surfaces,
  children,
}: {
  readonly surfaces: readonly WebSurface[];
  readonly children: ReactNode;
}) {
  return <SurfacesContext value={surfaces}>{children}</SurfacesContext>;
}

/** The surfaces the nearest `ItemActionsProvider` gives. */
export function useSurfaces(): readonly WebSurface[] {
  return use(SurfacesContext);
}
