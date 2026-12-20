import { useModules } from "../../api/modules.ts";
import { useSurfaces } from "../item-actions/item-actions-context.tsx";
import { moduleOpenWith, type PlacePickerSlot } from "../surfaces.ts";

/**
 * The place picker another module offers a form (docs/modules/decisions/0019-slots-offered-
 * through-the-shell-and-the-platform.md): the first module's that is on with the member's
 * permission on it meeting its `needs`; undefined for none, while the modules load, or without an
 * `ItemActionsProvider`, so the form keeps its place as text. The form's module never imports the
 * one offering it.
 */
export function usePlacePicker(): PlacePickerSlot | undefined {
  const surfaces = useSurfaces();
  const modules = useModules();
  if (!modules.isSuccess) return undefined;
  for (const surface of surfaces) {
    const slot = surface.placePicker;
    if (slot !== undefined && moduleOpenWith(surface.key, slot.needs, modules.data.modules)) {
      return slot;
    }
  }
  return undefined;
}
