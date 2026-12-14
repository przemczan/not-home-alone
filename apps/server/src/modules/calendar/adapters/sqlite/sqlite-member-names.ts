import { and, eq, inArray } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Db } from "../../../../platform/database/open.ts";
import type { NamedMember } from "../../ports/members.ts";

/**
 * Accounts' `members` table by the columns a name needs. A removed member's row stays, with their
 * display name, so the events they took part in still name them
 * (docs/accounts-and-access/decisions/0014-leaving-and-removing.md); the platform's members port
 * lists only members still in the family, so this reads the row itself.
 */
const membersTable = sqliteTable("members", {
  id: text("id").primaryKey(),
  familyId: text("family_id").notNull(),
  displayName: text("display_name").notNull(),
  removedAt: integer("removed_at", { mode: "timestamp_ms" }),
});

/** The names of the family's members, removed ones too, by id. */
export function memberNamesOf(
  db: Db,
  familyId: string,
  memberIds: readonly string[],
): ReadonlyMap<string, NamedMember> {
  if (memberIds.length === 0) return new Map();
  const rows = db
    .select()
    .from(membersTable)
    .where(and(eq(membersTable.familyId, familyId), inArray(membersTable.id, [...memberIds])))
    .all();
  return new Map(
    rows.map((row) => [
      row.id,
      { memberId: row.id, displayName: row.displayName, removed: row.removedAt !== null },
    ]),
  );
}
