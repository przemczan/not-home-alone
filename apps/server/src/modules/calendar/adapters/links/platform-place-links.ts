import type { ResolvedLink } from "@nothomealone/contracts";
import type { ModuleLinks } from "../../../../platform/modules/index.ts";
import type { PlaceLink } from "../../domain/event.ts";
import type { CalendarActor } from "../../domain/event-permissions.ts";
import type { PlaceLinks } from "../../ports/place-links.ts";

/** Events' place links resolved by the platform's link resolver, which answers each member on every read. */
export class PlatformPlaceLinks implements PlaceLinks {
  readonly #links: ModuleLinks;

  constructor(links: ModuleLinks) {
    this.#links = links;
  }

  availableTitle(member: Omit<CalendarActor, "permission">, link: PlaceLink): string | undefined {
    const resolved = this.resolve(member, link);
    return resolved.state === "available" ? resolved.title : undefined;
  }

  /** The link as the member sees it now: what a response carries, never the stored key and id. */
  resolve(member: Omit<CalendarActor, "permission">, link: PlaceLink): ResolvedLink {
    return this.#links.resolve(member, link);
  }
}
