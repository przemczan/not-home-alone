import type { PlaceLink } from "../domain/event.ts";
import type { CalendarActor } from "../domain/event-permissions.ts";

/**
 * Other modules' items an event's place links to, as a member sees them now, which the platform's
 * link resolver answers: the calendar never imports the module it links to
 * (docs/modules/decisions/0017-links-as-built.md). It reads through the shared connection, so it
 * sees the caller's open transaction.
 */
export interface PlaceLinks {
  /**
   * The item's title as the member sees it now, empty when it has none; undefined when they may
   * not open it: its module off or not theirs to see, or the item gone or another's.
   */
  availableTitle(member: Omit<CalendarActor, "permission">, link: PlaceLink): string | undefined;
}
