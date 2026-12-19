import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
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

/** Every live event of Location; they carry ids only. */
export const locationEvents = [memberShownEvent, memberHiddenEvent] as const;

export type LocationLiveEvent = LiveEventPayload<(typeof locationEvents)[number]>;
