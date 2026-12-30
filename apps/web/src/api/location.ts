import {
  LOCATION_MODULE_KEY,
  locationConnectionRoutes,
  locationMapRoutes,
  locationPlaceRoutes,
  locationReminderRoutes,
  locationRoutes,
  locationSettingsRoutes,
  type AddPlace,
  type AddReminder,
  type ChangeLocationSettings,
  type ChangeLocationSharing,
  type ChangeLocationSwitch,
  type ChangePlace,
  type ChangeReminder,
  type ConnectionsChoice,
  type CreateTemporaryShare,
  type LocationSettings,
  type LocationSharing,
  type MapArea,
  type MapFlavor,
  type Place,
  type PlaceAlert,
  type PlaceAlerts,
  type ReminderList,
} from "@nothomealone/contracts";
import {
  hashKey,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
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

/** The caller's own reminders at a place, with their switch for using their location. */
export const locationRemindersQueryKey = [...locationQueryKey, "reminders"] as const;

/** Every "What connections know" the caller reads. */
export const locationConnectionsQueryKey = [...locationQueryKey, "connections"] as const;

/** The caller's own "What connections know". */
export const locationOwnConnectionsQueryKey = [...locationConnectionsQueryKey, "me"] as const;

/** The same choice for a Child without control, as a Parent reads it. */
export function locationChildConnectionsQueryKey(childId: string) {
  return [...locationConnectionsQueryKey, childId] as const;
}

/**
 * How often what connections are told now is read again: a member hears no live event of their own
 * positions, and none tells that the newest one got too old.
 */
const CONNECTIONS_TOLD_INTERVAL_MS = 60_000;

/** The longest a browser timer waits; a later moment is waited for again then. */
export const MAX_TIMER_MS = 2_147_483_647;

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
      // Whether the member shares decides whether reminders about themselves can work.
      void queryClient.invalidateQueries({ queryKey: locationRemindersQueryKey });
      void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
    },
  });
}

/** Turns the caller's location on for exactly what is named, pauses it or turns it off. */
export function useChangeLocationSwitch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ChangeLocationSwitch) =>
      callRoute(locationRoutes.changeLocationSwitch, { body: change }),
    onSuccess: (sharing: LocationSharing) => {
      queryClient.setQueryData<LocationSharing>(locationSharingQueryKey, sharing);
      void queryClient.invalidateQueries({ queryKey: locationMembersQueryKey });
      void queryClient.invalidateQueries({ queryKey: locationRemindersQueryKey });
      void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
    },
  });
}

/** Starts a "Share my location for a while". */
export function useCreateTemporaryShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (share: CreateTemporaryShare) =>
      callRoute(locationRoutes.createTemporaryShare, { body: share }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
      return queryClient.invalidateQueries({ queryKey: locationSharingQueryKey });
    },
  });
}

/** Ends one of the caller's "Share my location for a while" now. */
export function useDeleteTemporaryShare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      callRoute(locationRoutes.deleteTemporaryShare, { params: { shareId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
      return queryClient.invalidateQueries({ queryKey: locationSharingQueryKey });
    },
  });
}

/** Which ticked places connections may know the caller is at, and what they are told now. */
export function useOwnConnectionsChoice() {
  return useQuery({
    queryKey: locationOwnConnectionsQueryKey,
    queryFn: () => callRoute(locationConnectionRoutes.getOwnConnectionsChoice),
    refetchInterval: CONNECTIONS_TOLD_INTERVAL_MS,
  });
}

/**
 * Shows the choice the server answered at once, over any read still under way, which may be older.
 */
function useConnectionsChoiceSaved(queryKey: QueryKey) {
  const queryClient = useQueryClient();
  return async (choice: ConnectionsChoice) => {
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<ConnectionsChoice>(queryKey, choice);
  };
}

/** Sets the caller's own choice. A refusal may mean a Parent decides now, so it is read again. */
export function useSetOwnConnectionsChoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mayKnow: boolean) =>
      callRoute(locationConnectionRoutes.setOwnConnectionsChoice, { body: { mayKnow } }),
    onSuccess: useConnectionsChoiceSaved(locationOwnConnectionsQueryKey),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: locationOwnConnectionsQueryKey });
      void queryClient.invalidateQueries({ queryKey: locationSharingQueryKey });
    },
  });
}

/** The choice of a Child without control; Parents only, anyone else is refused. */
export function useChildConnectionsChoice(childId: string) {
  return useQuery({
    queryKey: locationChildConnectionsQueryKey(childId),
    queryFn: () =>
      callRoute(locationConnectionRoutes.getConnectionsChoiceOf, { params: { memberId: childId } }),
    refetchInterval: CONNECTIONS_TOLD_INTERVAL_MS,
  });
}

/** A Parent sets it. A refusal may mean the Child decides now, so both are read again. */
export function useSetChildConnectionsChoice(childId: string) {
  const queryClient = useQueryClient();
  const queryKey = locationChildConnectionsQueryKey(childId);
  return useMutation({
    mutationFn: (mayKnow: boolean) =>
      callRoute(locationConnectionRoutes.setConnectionsChoiceOf, {
        params: { memberId: childId },
        body: { mayKnow },
      }),
    onSuccess: useConnectionsChoiceSaved(queryKey),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: locationControlQueryKey(childId) });
    },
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
      const connectionsKey = locationChildConnectionsQueryKey(childId);
      // The Child may have changed it while deciding, so it is never shown as it was before.
      if (!decidesOwnLocation) queryClient.removeQueries({ queryKey: connectionsKey });
      return queryClient.invalidateQueries({
        queryKey: locationQueryKey,
        // Refused to a Parent while the Child decides, and its row is about to go: not read again.
        predicate: (query) => !decidesOwnLocation || query.queryHash !== hashKey(connectionsKey),
      });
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
        queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey }),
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
export function useLocationPlaces(enabled = true) {
  return useQuery({
    queryKey: locationPlacesQueryKey,
    queryFn: () => callRoute(locationPlaceRoutes.listLocationPlaces),
    enabled,
  });
}

/** The places list with a place added or replaced, by name as the server sorts them. */
function withPlace(places: readonly Place[], place: Place): Place[] {
  const others = places.filter((other) => other.id !== place.id);
  return [...others, place].toSorted((a, b) => a.name.localeCompare(b.name));
}

/** Puts the place the server answered into the list at once, then reads the list again. */
function usePlaceSaved() {
  const queryClient = useQueryClient();
  return async (place: Place) => {
    queryClient.setQueryData<{ places: Place[] }>(locationPlacesQueryKey, (old) =>
      old === undefined ? old : { places: withPlace(old.places, place) },
    );
    void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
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

/** Lets connections know who is at a place, or no longer; Parents only. */
export function useTickLocationPlace() {
  const saved = usePlaceSaved();
  return useMutation({
    mutationFn: ({ placeId, ticked }: { readonly placeId: string; readonly ticked: boolean }) =>
      callRoute(
        ticked
          ? locationConnectionRoutes.tickPlaceForConnections
          : locationConnectionRoutes.untickPlaceForConnections,
        { params: { placeId } },
      ),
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
      void queryClient.invalidateQueries({ queryKey: locationConnectionsQueryKey });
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

/** How soon a pause that is over by this browser's clock, but not yet by the server's, is read again. */
const PAUSE_OVER_RETRY_MS = 30_000;

/** How long until the first pause a reminder waits for ends, in ms; false while none is on. */
function untilNextPauseEnds(list: ReminderList | undefined): number | false {
  const now = Date.now();
  const waits = (list?.reminders ?? []).flatMap(({ notWorking }) => {
    if (notWorking?.pausedUntil === undefined) return [];
    const wait = new Date(notWorking.pausedUntil).getTime() - now;
    return [wait > 0 ? wait : PAUSE_OVER_RETRY_MS];
  });
  return waits.length === 0 ? false : Math.min(...waits, MAX_TIMER_MS);
}

/**
 * The caller's own reminders, each with the server's reason when it can't work, and their switch
 * "Use my location for my own reminders" (docs/location/reminders.md).
 */
export function useLocationReminders() {
  return useQuery({
    queryKey: locationRemindersQueryKey,
    queryFn: () => callRoute(locationReminderRoutes.listLocationReminders),
    // A pause ends by itself, with no live event: the reminders about that person work again then.
    refetchInterval: (query) => untilNextPauseEnds(query.state.data),
  });
}

/**
 * Reads the reminders again. A change waits for it, as only the server knows which group each
 * reminder is in now and why it can't work.
 */
function useRemindersChanged() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: locationRemindersQueryKey });
}

/** Adds a reminder; the answer says whether it can work, and why not. */
export function useAddLocationReminder() {
  const changed = useRemindersChanged();
  return useMutation({
    mutationFn: (reminder: AddReminder) =>
      callRoute(locationReminderRoutes.addLocationReminder, { body: reminder }),
    onSuccess: changed,
  });
}

/** Changes a reminder; one that came stays so until it is set again. */
export function useChangeLocationReminder() {
  const changed = useRemindersChanged();
  return useMutation({
    mutationFn: ({ id, change }: { readonly id: string; readonly change: ChangeReminder }) =>
      callRoute(locationReminderRoutes.changeLocationReminder, {
        params: { reminderId: id },
        body: change,
      }),
    onSuccess: changed,
  });
}

/** Deletes reminders, or clears those that came; they can be restored for a day. */
export function useDeleteLocationReminders() {
  const changed = useRemindersChanged();
  return useMutation({
    mutationFn: (reminderIds: readonly string[]) =>
      Promise.all(
        reminderIds.map((reminderId) =>
          callRoute(locationReminderRoutes.deleteLocationReminder, { params: { reminderId } }),
        ),
      ),
    onSettled: changed,
  });
}

/** Brings back deleted or cleared reminders as they were, for Undo. */
export function useRestoreLocationReminders() {
  const changed = useRemindersChanged();
  return useMutation({
    mutationFn: (reminderIds: readonly string[]) =>
      Promise.all(
        reminderIds.map((reminderId) =>
          callRoute(locationReminderRoutes.restoreLocationReminder, { params: { reminderId } }),
        ),
      ),
    onSettled: changed,
  });
}

/** Sets a reminder that came once more, from now on. */
export function useSetLocationReminderAgain() {
  const changed = useRemindersChanged();
  return useMutation({
    mutationFn: (reminderId: string) =>
      callRoute(locationReminderRoutes.setLocationReminderAgain, { params: { reminderId } }),
    onSuccess: changed,
  });
}
