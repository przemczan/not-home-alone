import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SharingSettings } from "../../domain/who-sees-whom.ts";
import type { SharingSettingsRepository } from "../../ports/sharing-repository.ts";
import { locationSharing, locationSharingChoices } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteSharingSettingsRepository implements SharingSettingsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, memberId: string): SharingSettings | undefined {
    return this.list(familyId).find((settings) => settings.memberId === memberId);
  }

  list(familyId: string): readonly SharingSettings[] {
    const rows = this.#db
      .select()
      .from(locationSharing)
      .where(eq(locationSharing.familyId, familyId))
      .orderBy(asc(locationSharing.memberId))
      .all();
    const choices = this.#db
      .select()
      .from(locationSharingChoices)
      .where(eq(locationSharingChoices.familyId, familyId))
      .orderBy(asc(locationSharingChoices.viewerId))
      .all();
    return rows.map((row) => ({
      memberId: row.memberId,
      chosenViewerIds: choices
        .filter((choice) => choice.memberId === row.memberId)
        .map((choice) => choice.viewerId),
      pausedUntil: row.pausedUntil,
      stopped: row.stopped,
      onSince: row.onSince,
      onForSharesOnly: row.onForSharesOnly,
      decidesOwnLocation: row.decidesOwnLocation,
      noticeShownAt: row.noticeShownAt,
      checkInRecipientIds: row.checkInRecipientIds,
    }));
  }

  save(familyId: string, settings: SharingSettings): void {
    // The phone's reported state is written elsewhere, so saving settings leaves it as it is.
    const values = {
      pausedUntil: settings.pausedUntil,
      stopped: settings.stopped,
      onSince: settings.onSince,
      onForSharesOnly: settings.onForSharesOnly,
      decidesOwnLocation: settings.decidesOwnLocation,
      noticeShownAt: settings.noticeShownAt,
      checkInRecipientIds: settings.checkInRecipientIds,
    };
    this.#db
      .insert(locationSharing)
      .values({ familyId, memberId: settings.memberId, ...values })
      .onConflictDoUpdate({
        target: [locationSharing.familyId, locationSharing.memberId],
        set: values,
      })
      .run();
    this.#db
      .delete(locationSharingChoices)
      .where(
        and(
          eq(locationSharingChoices.familyId, familyId),
          eq(locationSharingChoices.memberId, settings.memberId),
        ),
      )
      .run();
    const viewerIds = [...new Set(settings.chosenViewerIds)];
    if (viewerIds.length === 0) return;
    this.#db
      .insert(locationSharingChoices)
      .values(viewerIds.map((viewerId) => ({ familyId, memberId: settings.memberId, viewerId })))
      .run();
  }
}
