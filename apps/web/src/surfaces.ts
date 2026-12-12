import type { WebSurface } from "./shell/surfaces.ts";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";

/** Every module's web surface, in navigation order. The shopping list is the first module. */
export const surfaces: readonly WebSurface[] = [shoppingListSurface];
