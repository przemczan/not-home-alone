import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { members } from "./schema.ts";

/**
 * The time zone the member set in their profile, or null when they follow the family's (0025),
 * read through `tx` so it sees a change saved in the same transaction. Null for a removed or unknown
 * member too.
 */
export function memberOwnTimeZone(tx: Db, familyId: string, memberId: string): string | null {
  const row = tx
    .select({ timeZone: members.timeZone })
    .from(members)
    .where(and(eq(members.familyId, familyId), eq(members.id, memberId), isNull(members.removedAt)))
    .get();
  return row?.timeZone ?? null;
}

/**
 * Every member of the family, read through `tx`: a family zone change touches each one's reminders,
 * as a timed task's due moment is read in the family's zone even for a member with their own.
 */
export function memberIdsOfFamily(tx: Db, familyId: string): string[] {
  return tx
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.familyId, familyId), isNull(members.removedAt)))
    .all()
    .map((row) => row.id);
}
