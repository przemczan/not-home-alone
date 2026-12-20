import {
  LOCATION_MODULE_KEY,
  locationMapRoutes,
  locationRoutes,
  locationSettingsRoutes,
  type ChangeLocationSettings,
  type ChangeLocationSharing,
  type CreateTemporaryShare,
  type LocationSettings,
  type LocationSharing,
  type MapArea,
  type MapFlavor,
} from "@nothomealone/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
