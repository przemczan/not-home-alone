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
 * A member who lets connections know when they are home got home. Only connections with "Know who is
 * home" hear it and the three below, never a member
 * (docs/integrations/home-assistant.md#home-or-away).
 */
export const memberGotHomeEvent = defineLiveEvent("location.member-got-home", {
  memberId: locationMemberIdSchema,
});

/** A member who lets connections know when they are home left home. */
export const memberLeftHomeEvent = defineLiveEvent("location.member-left-home", {
  memberId: locationMemberIdSchema,
});

/** Someone left, and now every member who lets connections know is away. */
export const everyoneOutEvent = defineLiveEvent("location.everyone-out", {});

/** The first one is back after every member who lets connections know was away. */
export const someoneHomeEvent = defineLiveEvent("location.someone-home", {
  memberId: locationMemberIdSchema,
});

/**
 * The member's own reminders, or what makes them work, changed, such as one that came. Only that
 * member hears it; their reminders refetch (docs/location/reminders.md).
 */
export const remindersChangedEvent = defineLiveEvent("location.reminders-changed", {});

/** Every live event of Location; they carry ids only. */
export const locationEvents = [
  memberShownEvent,
  memberHiddenEvent,
  positionChangedEvent,
  placeChangedEvent,
  placeDeletedEvent,
  mapChangedEvent,
  memberGotHomeEvent,
  memberLeftHomeEvent,
  everyoneOutEvent,
  someoneHomeEvent,
  remindersChangedEvent,
] as const;

export type LocationLiveEvent = LiveEventPayload<(typeof locationEvents)[number]>;
