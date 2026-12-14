import type { WebSurface } from "./shell/surfaces.ts";
import { notesSurface } from "./surfaces/notes/notes-surface.tsx";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";

/**
 * Every module's web surface, in navigation order: Shopping, Calendar, Chat, Tasks, Notes
 * (docs/design-system/spec.md › Navigation). The shopping list is the first module built.
 */
export const surfaces: readonly WebSurface[] = [shoppingListSurface, notesSurface];
