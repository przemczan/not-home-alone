import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { placeIdSchema } from "./places.ts";
import { locationMemberIdSchema } from "./routes.ts";

/**
 * The member now shows to the viewer who hears it: they started sharing with them, or the state
 * the viewer is shown of them changed, such as "Not sharing" to "Paused until …". Only that viewer
 * hears it; the map refetches (docs/location/api.md#live-update-events).
 */
export const memberShownEvent = defineLiveEvent("location.member-shown", {
  memberId: locationMemberIdSchema,
});

/**
 * The member stopped sharing with the viewer who hears it, or paused for them, or no longer shows
 * them a state at all. Only that viewer hears it; the map refetches.
 */
export const memberHiddenEvent = defineLiveEvent("location.member-hidden", {
  memberId: locationMemberIdSchema,
});

/**
 * The member's newest position changed, or was deleted with their history. Only the members who
 * may see that member's position now hear it, at most once per upload; the map refetches.
 */
export const positionChangedEvent = defineLiveEvent("location.position-changed", {
  memberId: locationMemberIdSchema,
});

/** A place was added or changed. Everyone with view hears it; the places refetch. */
export const placeChangedEvent = defineLiveEvent("location.place-changed", {
  placeId: placeIdSchema,
});

/** A place was deleted, with everyone's alerts for it. Everyone with view hears it. */
export const placeDeletedEvent = defineLiveEvent("location.place-deleted", {
  placeId: placeIdSchema,
});

/**
 * The map the apps draw changed: an admin chose another source, or a map file finished
 * downloading. Everyone with view hears it; the map's description refetches and the map draws again
 * (docs/location/design/location-fixes.html#a-source).
 */
export const mapChangedEvent = defineLiveEvent("location.map-changed", {});

/**
 * A member who lets connections know arrived at a place a Parent ticked for them. Only connections
 * with the ability `knowWhoIsHome` hear it and the one below, never a member
 * (docs/integrations/decisions/0008-places-for-connections.md#events).
 */
export const memberArrivedAtPlaceEvent = defineLiveEvent("location.member-arrived-at-place", {
  memberId: locationMemberIdSchema,
  placeId: placeIdSchema,
});

/** A member who lets connections know left a ticked place. */
export const memberLeftPlaceEvent = defineLiveEvent("location.member-left-place", {
  memberId: locationMemberIdSchema,
  placeId: placeIdSchema,
});

/**
 * The member's own reminders, or what makes them work, changed, such as one that came. Only that
 * member hears it; their reminders refetch (docs/location/reminders.md).
 */
export const remindersChangedEvent = defineLiveEvent("location.reminders-changed", {});

/**
 * The member's own location settings changed on any of their devices: the switch, who sees them, a
 * "Share for a while", or what connections may know. Only that member hears it; their settings
 * refetch (docs/location/decisions/0012-one-location-switch.md#the-api).
 */
export const ownLocationChangedEvent = defineLiveEvent("location.own-location-changed", {});

/** Every live event of Location; they carry ids only. */
export const locationEvents = [
  memberShownEvent,
  memberHiddenEvent,
  positionChangedEvent,
  placeChangedEvent,
  placeDeletedEvent,
  mapChangedEvent,
  memberArrivedAtPlaceEvent,
  memberLeftPlaceEvent,
  remindersChangedEvent,
  ownLocationChangedEvent,
] as const;

export type LocationLiveEvent = LiveEventPayload<(typeof locationEvents)[number]>;
