import { CHAT_MODULE_KEY } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { NotificationTextRenderer } from "../../../../platform/notifications/notification-text.ts";
import type { ConversationNames } from "../../ports/conversation-names.ts";

/** The language a text falls back to for a member who is no longer found. */
const FALLBACK_LANGUAGE: Language = "en";

/** General's name from the module's translations, in the member's language. */
export class PlatformConversationNames implements ConversationNames {
  readonly #members: Pick<ModulePlatform["members"], "find">;
  readonly #texts = new NotificationTextRenderer(FALLBACK_LANGUAGE);

  constructor(members: Pick<ModulePlatform["members"], "find">) {
    this.#members = members;
  }

  general(memberId: string): string {
    const language = this.#members.find(memberId)?.language ?? FALLBACK_LANGUAGE;
    return this.#texts.text(CHAT_MODULE_KEY, "general", language);
  }
}
