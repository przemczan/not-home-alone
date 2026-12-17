import type {
  LinkedItem,
  LinkTargetContext,
  ModuleLinkTarget,
} from "../../../platform/modules/index.ts";
import { parseProfileBirthdayId } from "../domain/birthdays.ts";
import { maySee } from "../domain/event-permissions.ts";
import { eventPath } from "../domain/event-path.ts";
import type { EventRepository } from "../ports/event-repository.ts";

/**
 * How links to events resolve (docs/modules/decisions/0017-links-as-built.md): by the rule that
 * shows an event on its own screen, so a shared event answers every member and a private one its
 * owner alone. A link names the series by its event id, never one occurrence, so it keeps
 * answering after one occurrence is changed or deleted, and after "this and following" splits the
 * series, as the original keeps its id. A profile birthday isn't an event of the calendar's and has
 * no screen of its own, so its id answers nothing.
 */
export class CalendarLinkTarget implements ModuleLinkTarget {
  readonly #events: EventRepository;

  constructor(events: EventRepository) {
    this.#events = events;
  }

  resolve({ familyId, member, itemId }: LinkTargetContext): LinkedItem | undefined {
    if (parseProfileBirthdayId(itemId) !== undefined) return undefined;
    const series = this.#events.find(familyId, itemId);
    if (series === undefined || !maySee(member, series.event)) return undefined;
    return { title: series.event.title, path: eventPath(series.event.id) };
  }
}
