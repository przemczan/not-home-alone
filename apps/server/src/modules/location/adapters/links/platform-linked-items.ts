import type { ResolvedLink } from "@nothomealone/contracts";
import type { ModuleLinks } from "../../../../platform/modules/index.ts";
import type { ReminderLink } from "../../domain/reminders.ts";
import type { LinkedItems, LinkReader } from "../../ports/linked-items.ts";

/** Reminders' links resolved by the platform's link resolver, which answers each member on every read. */
export class PlatformLinkedItems implements LinkedItems {
  readonly #links: ModuleLinks;

  constructor(links: ModuleLinks) {
    this.#links = links;
  }

  isAvailableTo(reader: LinkReader, link: ReminderLink): boolean {
    return this.resolve(reader, link).state === "available";
  }

  /** The link as the member sees it now: what a response carries, never the stored key and id. */
  resolve(reader: LinkReader, link: ReminderLink): ResolvedLink {
    return this.#links.resolve(reader, link);
  }
}
