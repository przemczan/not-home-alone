import { and, eq, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  locationLatest,
  locationPlaceAlerts,
  locationPlacePresence,
  locationPlaces,
  locationPositions,
  locationSettings,
  locationSharing,
  locationSharingChoices,
  locationSharingPeriods,
  locationTemporaryShares,
} from "./schema.ts";

/**
 * Deletes a removed member's positions, newest position, sharing rows, choices, temporary shares
 * and sharing periods (as sharer and as viewer), the alerts they chose and the alerts about them,
 * and their place presence, through `db`, the platform's open transaction. They are also taken out
 * of the other members' choices, temporary shares (a share left with no viewer is deleted) and
 * default check-in recipients. The places they created stay: a place is a shared item
 * (docs/location/data.md#a-removed-member).
 */
export function deleteRemovedMembersLocation(db: Db, familyId: string, memberId: string): void {
  db.delete(locationPositions)
    .where(and(eq(locationPositions.familyId, familyId), eq(locationPositions.memberId, memberId)))
    .run();
  db.delete(locationLatest)
    .where(and(eq(locationLatest.familyId, familyId), eq(locationLatest.memberId, memberId)))
    .run();
  db.delete(locationSharingChoices)
    .where(
      and(
        eq(locationSharingChoices.familyId, familyId),
        or(
          eq(locationSharingChoices.memberId, memberId),
          eq(locationSharingChoices.viewerId, memberId),
        ),
      ),
    )
    .run();
  db.delete(locationSharingPeriods)
    .where(
      and(
        eq(locationSharingPeriods.familyId, familyId),
        or(
          eq(locationSharingPeriods.memberId, memberId),
          eq(locationSharingPeriods.viewerId, memberId),
        ),
      ),
    )
    .run();
  db.delete(locationPlaceAlerts)
    .where(
      and(
        eq(locationPlaceAlerts.familyId, familyId),
        or(
          eq(locationPlaceAlerts.memberId, memberId),
          eq(locationPlaceAlerts.subjectMemberId, memberId),
        ),
      ),
    )
    .run();
  db.delete(locationPlacePresence)
    .where(
      and(
        eq(locationPlacePresence.familyId, familyId),
        eq(locationPlacePresence.memberId, memberId),
      ),
    )
    .run();

  // The viewer lists are JSON, so they are rewritten in code, not by a query.
  for (const share of db
    .select()
    .from(locationTemporaryShares)
    .where(eq(locationTemporaryShares.familyId, familyId))
    .all()) {
    if (share.memberId === memberId) {
      db.delete(locationTemporaryShares).where(eq(locationTemporaryShares.id, share.id)).run();
      continue;
    }
    if (!share.viewerIds.includes(memberId)) continue;
    const viewerIds = share.viewerIds.filter((viewerId) => viewerId !== memberId);
    if (viewerIds.length === 0) {
      db.delete(locationTemporaryShares).where(eq(locationTemporaryShares.id, share.id)).run();
    } else {
      db.update(locationTemporaryShares)
        .set({ viewerIds })
        .where(eq(locationTemporaryShares.id, share.id))
        .run();
    }
  }
  for (const sharing of db
    .select()
    .from(locationSharing)
    .where(eq(locationSharing.familyId, familyId))
    .all()) {
    if (sharing.memberId === memberId) continue;
    if (!sharing.checkInRecipientIds.includes(memberId)) continue;
    db.update(locationSharing)
      .set({ checkInRecipientIds: sharing.checkInRecipientIds.filter((id) => id !== memberId) })
      .where(
        and(eq(locationSharing.familyId, familyId), eq(locationSharing.memberId, sharing.memberId)),
      )
      .run();
  }
  db.delete(locationSharing)
    .where(and(eq(locationSharing.familyId, familyId), eq(locationSharing.memberId, memberId)))
    .run();
}

/** Deletes every Location table's rows of the family, through `db`, the open transaction. */
export function deleteLocationData(db: Db, familyId: string): void {
  db.delete(locationPlacePresence).where(eq(locationPlacePresence.familyId, familyId)).run();
  db.delete(locationPlaceAlerts).where(eq(locationPlaceAlerts.familyId, familyId)).run();
  db.delete(locationPlaces).where(eq(locationPlaces.familyId, familyId)).run();
  db.delete(locationSharingPeriods).where(eq(locationSharingPeriods.familyId, familyId)).run();
  db.delete(locationTemporaryShares).where(eq(locationTemporaryShares.familyId, familyId)).run();
  db.delete(locationSharingChoices).where(eq(locationSharingChoices.familyId, familyId)).run();
  db.delete(locationSharing).where(eq(locationSharing.familyId, familyId)).run();
  db.delete(locationLatest).where(eq(locationLatest.familyId, familyId)).run();
  db.delete(locationPositions).where(eq(locationPositions.familyId, familyId)).run();
  db.delete(locationSettings).where(eq(locationSettings.familyId, familyId)).run();
}
