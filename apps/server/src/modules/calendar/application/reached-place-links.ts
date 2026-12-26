import type { PlaceLinks } from "../ports/place-links.ts";

/**
 * Place links as a member's assistant sees them: one to an item of a module the assistant may not
 * reach isn't available, even when the member may open it (docs/integrations/assistants.md#actions).
 */
export function reachedPlaceLinks(
  placeLinks: PlaceLinks,
  reaches: (moduleKey: string) => boolean,
): PlaceLinks {
  return {
    availableTitle: (member, link) =>
      reaches(link.module) ? placeLinks.availableTitle(member, link) : undefined,
  };
}
