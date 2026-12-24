import type { WebSurface } from "./shell/surfaces.ts";
import { calendarSurface } from "./surfaces/calendar/calendar-surface.tsx";
import { chatSurface } from "./surfaces/chat/chat-surface.tsx";
import { documentsSurface } from "./surfaces/documents/documents-surface.tsx";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import { notesSurface } from "./surfaces/notes/notes-surface.tsx";
import { rewardsSurface } from "./surfaces/rewards/rewards-surface.tsx";
import { shoppingListSurface } from "./surfaces/shopping-list/shopping-list-surface.tsx";
import { tasksSurface } from "./surfaces/tasks/tasks-surface.tsx";

/**
 * Every module's web surface, in navigation order: Shopping, Calendar, Chat, Tasks, Rewards, Notes,
 * Location, Documents (docs/design-system/spec.md › Navigation). The shopping list was the first
 * module built.
 */
export const surfaces: readonly WebSurface[] = [
  shoppingListSurface,
  calendarSurface,
  chatSurface,
  tasksSurface,
  rewardsSurface,
  notesSurface,
  locationSurface,
  documentsSurface,
];
