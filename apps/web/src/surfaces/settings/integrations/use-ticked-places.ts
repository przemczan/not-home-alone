import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";
import { useLocationPlaces } from "../../../api/location.ts";
import { useModules } from "../../../api/modules.ts";
import { moduleAccess } from "../../../shell/surfaces.ts";

/**
 * The names of the places a Parent ticked for connections; undefined while they aren't read, or when
 * the admin has no access to Location.
 */
export function useTickedPlaces(): readonly string[] | undefined {
  const modules = useModules().data?.modules;
  const mayRead = modules !== undefined && moduleAccess(LOCATION_MODULE_KEY, modules) === "open";
  const places = useLocationPlaces(mayRead).data?.places;
  return mayRead
    ? places?.filter((place) => place.connectionsMayKnow === true).map((place) => place.name)
    : undefined;
}
