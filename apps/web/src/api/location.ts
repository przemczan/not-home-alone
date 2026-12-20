import {
  LOCATION_MODULE_KEY,
  locationMapRoutes,
  locationPlaceRoutes,
  locationRoutes,
  locationSettingsRoutes,
  type AddPlace,
  type ChangeLocationSettings,
  type ChangeLocationSharing,
  type ChangePlace,
  type CreateTemporaryShare,
  type LocationSettings,
  type LocationSharing,
  type MapArea,
  type MapFlavor,
  type Place,
  type PlaceAlert,
  type PlaceAlerts,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { callRoute } from "./client.ts";

/**
 * Every query of Location starts with the module's key, so the live-updates provider refetches
 * them all when the module is switched or the member's permission on it changes.
 */
export const locationQueryKey = [LOCATION_MODULE_KEY] as const;

/** The members on the caller's map, with their state and newest position. */
export const locationMembersQueryKey = [...locationQueryKey, "members"] as const;

/** Every member's history, of any range. */
export const locationHistoryQueryKey = [...locationQueryKey, "history"] as const;

/** A member's history between two instants, the bounds of the day shown. */
function memberHistoryQueryKey(memberId: string, from: string, to: string) {
  return [...locationHistoryQueryKey, memberId, from, to] as const;
}

/** The map the web draws, per flavour and language. */
export const locationMapQueryKey = [...locationQueryKey, "map"] as const;

/** The caller's own sharing settings. */
export const locationSharingQueryKey = [...locationQueryKey, "sharing"] as const;

/** The family's Location settings, an admin's. */
export const locationSettingsQueryKey = [...locationQueryKey, "settings"] as const;

/** The family's places. */
export const locationPlacesQueryKey = [...locationQueryKey, "places"] as const;

/** The caller's own arrive and leave alerts. */
export const locationPlaceAlertsQueryKey = [...locationQueryKey, "place-alerts"] as const;

/** How often the settings are read while a map download runs, to show its progress. */
const DOWNLOAD_PROGRESS_INTERVAL_MS = 2_000;

/** The members on the caller's map: who shares with them, and whose state they are shown. */
export function useLocationMembers() {
  return useQuery({
    queryKey: locationMembersQueryKey,
    queryFn: () => callRoute(locationRoutes.listLocationMembers),
  });
}

/** A member's path between two instants, only from times they shared with the caller. */
export function useLocationHistory(memberId: string, from: string, to: string) {
  return useQuery({
    queryKey: memberHistoryQueryKey(memberId, from, to),
    queryFn: () =>
      callRoute(locationRoutes.getLocationHistory, { params: { memberId }, query: { from, to } }),
  });
}

/** The map to draw: its source, whether it is ready, its attribution and its style. */
export function useLocationMap(flavor: MapFlavor, lang: string) {
  return useQuery({
    queryKey: [...locationMapQueryKey, flavor, lang],
    queryFn: () => callRoute(locationMapRoutes.getLocationMap, { query: { flavor, lang } }),
  });
}

/** Tells the server which members an open map shows; an empty list forgets the map at once. */
export function setLocationWatching(memberIds: readonly string[]): Promise<void> {
  return callRoute(locationRoutes.setLocationWatching, { body: { memberIds: [...memberIds] } });
}

/** "Locate now": asks the member's phone for a fresh position; a newer position is the answer. */
export function locateLocationMember(memberId: string): Promise<void> {
  return callRoute(locationRoutes.locateLocationMember, { params: { memberId } });
}

/**
 * The caller's own sharing settings, with the days of history the family keeps, which any member
 * who may view Location reads here.
 */
export function useLocationSharing(enabled = true) {
  return useQuery({
    queryKey: locationSharingQueryKey,
    queryFn: () => callRoute(locationRoutes.getLocationSharing),
    enabled,
  });
}

/** Replaces the caller's sharing settings; the answer is the settings now. */
export function useChangeLocationSharing() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeLocationSharing) =>
      callRoute(locationRoutes.changeLocationSharing, { body: change }),
    onSuccess: (sharing: LocationSharing) => {
      queryClient.setQueryData<LocationSharing>(locationSharingQueryKey, sharing);
    },
  });
}

/** Starts a "Share my location for a while". */
export function useCreateTemporaryShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (share: CreateTemporaryShare) =>
      callRoute(locationRoutes.createTemporaryShare, { body: share }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: locationSharingQueryKey }),
  });
}

/** Ends one of the caller's "Share my location for a while" now. */
export function useDeleteTemporaryShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      callRoute(locationRoutes.deleteTemporaryShare, { params: { shareId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: locationSharingQueryKey }),
  });
}

/** A Child's "Decides about their own location", as a Parent reads it. */
export function locationControlQueryKey(childId: string) {
  return [...locationQueryKey, "control", childId] as const;
}

/** A Child's "Decides about their own location"; Parents only. */
export function useLocationControl(childId: string, enabled = true) {
  return useQuery({
    queryKey: locationControlQueryKey(childId),
    queryFn: () => callRoute(locationRoutes.getLocationControl, { params: { childId } }),
    enabled,
  });
}

/** A Parent sets a Child's "Decides about their own location". */
export function useSetLocationControl(childId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (decidesOwnLocation: boolean) =>
      callRoute(locationRoutes.setLocationControl, {
        params: { childId },
        body: { decidesOwnLocation },
      }),
    onSuccess: (_answer, decidesOwnLocation) => {
      queryClient.setQueryData(locationControlQueryKey(childId), { decidesOwnLocation });
      return queryClient.invalidateQueries({ queryKey: locationQueryKey });
    },
  });
}

/** Deletes all of a member's positions, the newest included: the caller's own, or a Child's. */
export function useDeleteLocationHistory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) =>
      callRoute(locationRoutes.deleteLocationHistory, { params: { memberId } }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: locationMembersQueryKey }),
        queryClient.invalidateQueries({ queryKey: locationHistoryQueryKey }),
      ]),
  });
}

/** The family's Location settings, read again every few seconds while a map download runs. */
export function useLocationSettings() {
  return useQuery({
    queryKey: locationSettingsQueryKey,
    queryFn: () => callRoute(locationSettingsRoutes.getLocationSettings),
    refetchInterval: (query) =>
      query.state.data?.download?.state === "running" ? DOWNLOAD_PROGRESS_INTERVAL_MS : false,
  });
}

/**
 * Changes the history kept or the hosted map; the map is drawn again from the new source. The PUT
 * takes both, so the part left out is sent as last saved: changes run one after another and each
 * reads the settings the one before saved, so two quick saves of different parts keep both.
 */
export function useChangeLocationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: "location-settings" },
    mutationFn: (change: Partial<ChangeLocationSettings>) => {
      const saved = queryClient.getQueryData<LocationSettings>(locationSettingsQueryKey);
      if (saved === undefined) throw new Error("The Location settings aren't loaded.");
      return callRoute(locationSettingsRoutes.changeLocationSettings, {
        body: { historyDays: saved.historyDays, hostedMap: saved.hostedMap, ...change },
      });
    },
    onSuccess: async (settings: LocationSettings) => {
      queryClient.setQueryData<LocationSettings>(locationSettingsQueryKey, settings);
      // The sharing settings carry the days of history kept.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: locationMapQueryKey }),
        queryClient.invalidateQueries({ queryKey: locationSharingQueryKey }),
      ]);
    },
  });
}

/** Measures the map file an area takes, with the free space, to show before downloading. */
export function useMeasureLocationMap() {
  return useMutation({
    mutationFn: (area: MapArea) =>
      callRoute(locationSettingsRoutes.measureLocationMap, { body: { area } }),
  });
}

/** Starts downloading the area's map file; the settings then show its progress. */
export function useDownloadLocationMap() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (area: MapArea) =>
      callRoute(locationSettingsRoutes.downloadLocationMap, { body: { area } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: locationSettingsQueryKey }),
  });
}

/** The family's places, by name. */
export function useLocationPlaces() {
  return useQuery({
    queryKey: locationPlacesQueryKey,
    queryFn: () => callRoute(locationPlaceRoutes.listLocationPlaces),
  });
}

/** The places list with a place added or replaced, by name as the server sorts them. */
function withPlace(places: readonly Place[], place: Place): Place[] {
  return [...places.filter((other) => other.id !== place.id), place].toSorted((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/** Puts the place the server answered into the list at once, then reads the list again. */
function usePlaceSaved() {
  const queryClient = useQueryClient();
  return async (place: Place) => {
    queryClient.setQueryData<{ places: Place[] }>(locationPlacesQueryKey, (old) =>
      old === undefined ? old : { places: withPlace(old.places, place) },
    );
    await queryClient.invalidateQueries({ queryKey: locationPlacesQueryKey });
  };
}

/** Adds a place by its pin; it turns on no alerts. */
export function useAddLocationPlace() {
  const saved = usePlaceSaved();
  return useMutation({
    mutationFn: (place: AddPlace) =>
      callRoute(locationPlaceRoutes.addLocationPlace, { body: place }),
    onSuccess: saved,
  });
}

/** Renames a place, moves its pin or changes its radius. */
export function useChangeLocationPlace(placeId: string) {
  const saved = usePlaceSaved();
  return useMutation({
    mutationFn: (change: ChangePlace) =>
      callRoute(locationPlaceRoutes.changeLocationPlace, { params: { placeId }, body: change }),
    onSuccess: saved,
  });
}

/**
 * Deletes a place for the whole family, with everyone's alerts for it. The place leaves the list at
 * once; the lists are read again without waiting, so the page can go back to the places straight
 * away.
 */
export function useDeleteLocationPlace(placeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => callRoute(locationPlaceRoutes.deleteLocationPlace, { params: { placeId } }),
    onSuccess: () => {
      queryClient.setQueryData<{ places: Place[] }>(locationPlacesQueryKey, (old) =>
        old === undefined ? old : { places: old.places.filter((place) => place.id !== placeId) },
      );
      void queryClient.invalidateQueries({ queryKey: locationPlacesQueryKey });
      void queryClient.invalidateQueries({ queryKey: locationPlaceAlertsQueryKey });
    },
  });
}

/** The caller's own arrive and leave alerts. */
export function useLocationPlaceAlerts() {
  return useQuery({
    queryKey: locationPlaceAlertsQueryKey,
    queryFn: () => callRoute(locationPlaceRoutes.getLocationPlaceAlerts),
  });
}

const placeAlertsMutationKey = [...locationPlaceAlertsQueryKey, "set"] as const;

/**
 * Replaces the caller's alerts with the whole list. `save` changes the newest list, shows it at
 * once and sends it; saves run one after another, so a quick second switch is sent after the first
 * and keeps it. One that fails with none after it puts back the list before it; either way the
 * alerts are read again.
 */
export function useSetLocationPlaceAlerts() {
  const queryClient = useQueryClient();
  // The list last sent while saves are under way: a refetch landing meanwhile may show an older one.
  const latest = useRef<PlaceAlert[]>(undefined);
  const isLast = () => queryClient.isMutating({ mutationKey: placeAlertsMutationKey }) <= 1;
  const mutation = useMutation({
    mutationKey: placeAlertsMutationKey,
    scope: { id: "location-place-alerts" },
    mutationFn: ({ alerts }: { alerts: PlaceAlert[]; previous: PlaceAlerts | undefined }) =>
      callRoute(locationPlaceRoutes.setLocationPlaceAlerts, { body: { alerts } }),
    onSuccess: (answer: PlaceAlerts) => {
      // A later save already shows its own list; the last one to land sets the server's.
      if (isLast()) queryClient.setQueryData<PlaceAlerts>(locationPlaceAlertsQueryKey, answer);
    },
    onError: async (_error, { previous }) => {
      // With saves queued after it, the list before is out of date: the server's is read instead.
      if (isLast()) queryClient.setQueryData<PlaceAlerts>(locationPlaceAlertsQueryKey, previous);
      // A place deleted by someone else fails the whole list: the places are read again too.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: locationPlaceAlertsQueryKey }),
        queryClient.invalidateQueries({ queryKey: locationPlacesQueryKey }),
      ]);
    },
    onSettled: () => {
      if (isLast()) latest.current = undefined;
    },
  });
  return {
    save: (change: (alerts: readonly PlaceAlert[]) => PlaceAlert[]) => {
      const previous = queryClient.getQueryData<PlaceAlerts>(locationPlaceAlertsQueryKey);
      const base = latest.current ?? previous?.alerts;
      if (base === undefined) return;
      // The server refuses the whole list when one of its places is gone.
      const places = queryClient.getQueryData<{ places: Place[] }>(locationPlacesQueryKey)?.places;
      const alerts = change(base).filter(
        (alert) => places?.some((place) => place.id === alert.placeId) ?? true,
      );
      latest.current = alerts;
      void queryClient.cancelQueries({ queryKey: locationPlaceAlertsQueryKey });
      queryClient.setQueryData<PlaceAlerts>(locationPlaceAlertsQueryKey, { alerts });
      mutation.mutate({ alerts, previous });
    },
    error: mutation.error,
  };
}
