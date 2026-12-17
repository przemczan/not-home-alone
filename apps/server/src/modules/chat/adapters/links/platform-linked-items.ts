import type { ResolvedLink } from "@nothomealone/contracts";
import type { ModuleLinks } from "../../../../platform/modules/index.ts";
import type { ChatActor } from "../../domain/conversation-rules.ts";
import type { MessageLink } from "../../domain/message.ts";
import type { LinkedItems } from "../../ports/linked-items.ts";

/** Chat's links resolved by the platform's link resolver, which answers each member on every read. */
export class PlatformLinkedItems implements LinkedItems {
  readonly #links: ModuleLinks;

  constructor(links: ModuleLinks) {
    this.#links = links;
  }

  isAvailableTo(member: Omit<ChatActor, "permission">, link: MessageLink): boolean {
    return this.resolve(member, link).state === "available";
  }

  /** The link as the member sees it now: what a response carries, never the stored key and id. */
  resolve(member: Omit<ChatActor, "permission">, link: MessageLink): ResolvedLink {
    return this.#links.resolve(member, link);
  }
}
