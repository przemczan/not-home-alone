import { DOCUMENTS_MODULE_KEY } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { documentPath } from "../../domain/document-path.ts";
import type { DocumentReminder, ReminderSchedule } from "../../ports/reminder-schedule.ts";

/** The notification type's name, `documents.document-expires` in full, as documents.module.ts declares it. */
export const DOCUMENT_EXPIRES = "document-expires";

/**
 * Stores documents' reminders through the platform's port, on the connection the repositories
 * share, so inside the change's transaction. Their params hold the title and the date only, as the
 * text may show on a locked phone or in an email. `context` picks the title's variant; `date` is
 * the day's UTC midnight, which the text formats in UTC.
 */
export class PlatformReminderSchedule implements ReminderSchedule {
  readonly #platform: Pick<ModulePlatform, "reminders" | "notifications" | "database">;

  constructor(platform: Pick<ModulePlatform, "reminders" | "notifications" | "database">) {
    this.#platform = platform;
  }

  replace(documentId: string, reminders: readonly DocumentReminder[]): void {
    this.#platform.reminders.replaceForItem(this.#platform.database.db, {
      moduleKey: DOCUMENTS_MODULE_KEY,
      itemId: documentId,
      reminders: reminders.map(({ memberId, moment, title, choice, expiresOn }) => ({
        memberId,
        type: `${DOCUMENTS_MODULE_KEY}.${DOCUMENT_EXPIRES}`,
        moment,
        params: { context: choice, title, date: Date.parse(`${expiresOn}T00:00:00Z`) },
        link: documentPath(documentId),
      })),
    });
  }

  withdrawSent(documentId: string, memberIds?: readonly string[]): void {
    this.#platform.notifications.withdraw({
      moduleKey: DOCUMENTS_MODULE_KEY,
      itemId: documentId,
      ...(memberIds === undefined ? {} : { memberIds }),
    });
  }
}
