import { LOCATION_MODULE_KEY, type Place, type PlaceAlert } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useModules } from "../../api/modules.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { circleSpots, type MapPlace, type MapSpot } from "./map-view.ts";

/** A radius as the screens say it: "150 m", "1 km". */
export function useRadiusText(): (radiusM: number) => string {
  const { t } = useTranslation("location");
  return (radiusM) =>
    radiusM >= 1000
      ? t("places.kilometres", { count: Math.round(radiusM / 100) / 10 })
      : t("places.metres", { count: radiusM });
}

/** How many of the caller's switches are on for a place: each arrive and each leave counts. */
export function alertsOn(alerts: readonly PlaceAlert[], placeId: string): number {
  return alerts
    .filter((alert) => alert.placeId === placeId)
    .reduce((count, alert) => count + Number(alert.onArrive) + Number(alert.onLeave), 0);
}

/** Whether the caller has edit on Location: adds and changes places. */
export function useCanEditLocation(): boolean {
  const modules = useModules();
  return (
    modules.data?.modules.find((module) => module.key === LOCATION_MODULE_KEY)?.permission ===
    "edit"
  );
}

/** Whether the caller may tick places for connections: a Parent with edit on Location. */
export function useMayTickPlaces(): boolean {
  const session = useSession();
  const canEdit = useCanEditLocation();
  return canEdit && session.data?.signedIn === true && session.data.member.role === "parent";
}

/**
 * Whether the caller may delete the place: they added it, or they are a Parent or an admin
 * (docs/location/places.md, modules 0011). Edit on Location is checked apart.
 */
export function useMayDeletePlace(place: Place): boolean {
  const session = useSession();
  if (session.data?.signedIn !== true) return false;
  const me = session.data.member;
  return me.id === place.createdBy || me.role === "parent" || actsAsAdmin(me);
}

/** The places as the map draws them: faint and labelled, the one open stronger. */
export function mapPlacesOf(places: readonly Place[], emphasisedId?: string): MapPlace[] {
  return places.map((place) => ({
    id: place.id,
    name: place.name,
    longitude: place.longitude,
    latitude: place.latitude,
    radiusM: place.radiusM,
    icon: place.icon,
    emphasised: place.id === emphasisedId,
  }));
}

/** The spots that frame every place's whole circle. */
export function placesSpots(places: readonly Place[]): MapSpot[] {
  return places.flatMap((place) => circleSpots(place));
}
