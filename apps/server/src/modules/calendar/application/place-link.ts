import { PlaceLinkNotAvailable } from "../domain/errors.ts";
import type { PlaceLink } from "../domain/event.ts";
import type { PlaceLinks } from "../ports/place-links.ts";
import type { Actor } from "./actor.ts";

/**
 * Throws `PlaceLinkNotAvailable` for a place link newly set that the actor may not open. The link
 * the event or occurrence has already stays, so a change of other fields never fails on it.
 */
export function checkPlaceLink(
  placeLinks: PlaceLinks,
  actor: Actor,
  link: PlaceLink | null | undefined,
  current: PlaceLink | null = null,
): void {
  if (link === undefined || link === null || samePlaceLink(link, current)) return;
  if (placeLinks.availableTitle(actor, link) === undefined) throw new PlaceLinkNotAvailable();
}

function samePlaceLink(one: PlaceLink, other: PlaceLink | null): boolean {
  return other !== null && one.module === other.module && one.itemId === other.itemId;
}
