import { useModules } from "../../api/modules.ts";
import { useSurfaces } from "../item-actions/item-actions-context.tsx";
import { moduleOpenWith, type NewEventSlot } from "../surfaces.ts";

/**
 * The new event form another module offers (docs/modules/decisions/0020-new-event-through-the-
 * shell.md): the first module's that is on with the member's permission on it meeting its `needs`;
 * undefined for none, while the modules load, or without an `ItemActionsProvider`. The module
 * asking never imports the one offering it.
 */
export function useNewEvent(): NewEventSlot | undefined {
  const surfaces = useSurfaces();
  const modules = useModules();
  if (!modules.isSuccess) return undefined;
  for (const surface of surfaces) {
    const slot = surface.newEvent;
    if (slot !== undefined && moduleOpenWith(surface.key, slot.needs, modules.data.modules)) {
      return slot;
    }
  }
  return undefined;
}
