import { DOCUMENTS_MODULE_KEY } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { NotificationTextRenderer } from "../../../../platform/notifications/notification-text.ts";
import { dayIn } from "../../domain/calendar-day.ts";
import type { DocumentCategory } from "../../domain/document.ts";
import type { MemberLocale } from "../../ports/member-locale.ts";

/** The language a text falls back to for a member who is no longer found. */
const FALLBACK_LANGUAGE: Language = "en";

/** Reads a member's language and day from the platform, and texts from the module's translations. */
export class PlatformMemberLocale implements MemberLocale {
  readonly #platform: Pick<ModulePlatform, "members" | "timeZones" | "clock" | "database">;
  readonly #texts = new NotificationTextRenderer(FALLBACK_LANGUAGE);

  constructor(platform: Pick<ModulePlatform, "members" | "timeZones" | "clock" | "database">) {
    this.#platform = platform;
  }

  language(memberId: string): Language {
    return this.#platform.members.find(memberId)?.language ?? FALLBACK_LANGUAGE;
  }

  today(memberId: string): string {
    const { timeZones, database, clock } = this.#platform;
    return dayIn(timeZones.ofMember(database.db, memberId), clock.now());
  }

  categoryNames(memberId: string): Readonly<Record<DocumentCategory, string>> {
    const language = this.language(memberId);
    const nameOf = (category: DocumentCategory): string =>
      this.#texts.text(DOCUMENTS_MODULE_KEY, `categories.${category}`, language);
    return {
      warranties: nameOf("warranties"),
      insurance: nameOf("insurance"),
      car: nameOf("car"),
      home: nameOf("home"),
      identity: nameOf("identity"),
      health: nameOf("health"),
      money: nameOf("money"),
      contracts: nameOf("contracts"),
      "school-and-work": nameOf("school-and-work"),
      other: nameOf("other"),
    };
  }
}
