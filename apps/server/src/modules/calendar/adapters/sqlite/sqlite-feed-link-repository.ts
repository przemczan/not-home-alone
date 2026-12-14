import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { FeedLink, FeedLinkRepository } from "../../ports/feed-link-repository.ts";
import { calendarFeedLinks } from "./schema.ts";

type FeedLinkRow = typeof calendarFeedLinks.$inferSelect;

/** The family's feed links, a row a member, the secret's SHA-256 in place of the secret. */
export class SqliteFeedLinkRepository implements FeedLinkRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, id: string): FeedLink | undefined {
    const row = this.#db
      .select()
      .from(calendarFeedLinks)
      .where(and(eq(calendarFeedLinks.familyId, familyId), eq(calendarFeedLinks.id, id)))
      .get();
    return row === undefined ? undefined : linkOf(row);
  }

  ofMember(familyId: string, memberId: string): FeedLink | undefined {
    const row = this.#db.select().from(calendarFeedLinks).where(ofMember(familyId, memberId)).get();
    return row === undefined ? undefined : linkOf(row);
  }

  list(familyId: string): readonly FeedLink[] {
    return this.#db
      .select()
      .from(calendarFeedLinks)
      .where(eq(calendarFeedLinks.familyId, familyId))
      .all()
      .map(linkOf);
  }

  replace(link: FeedLink): void {
    // A new row rather than an update, so the old public id ends with the old secret.
    deleteFeedLinks(this.#db, link.familyId, link.memberId);
    this.#db
      .insert(calendarFeedLinks)
      .values({
        id: link.id,
        familyId: link.familyId,
        memberId: link.memberId,
        secretHash: Buffer.from(link.secretHash),
        onlyTakingPart: link.onlyTakingPart,
        createdAt: link.createdAt,
        lastFetchedAt: link.lastFetchedAt,
      })
      .run();
  }

  setOnlyTakingPart(familyId: string, memberId: string, onlyTakingPart: boolean): boolean {
    const result = this.#db
      .update(calendarFeedLinks)
      .set({ onlyTakingPart })
      .where(ofMember(familyId, memberId))
      .run();
    return result.changes > 0;
  }

  delete(familyId: string, memberId: string): boolean {
    return deleteFeedLinks(this.#db, familyId, memberId) > 0;
  }

  fetched(familyId: string, id: string, at: Date): void {
    this.#db
      .update(calendarFeedLinks)
      .set({ lastFetchedAt: at })
      .where(and(eq(calendarFeedLinks.familyId, familyId), eq(calendarFeedLinks.id, id)))
      .run();
  }
}

/**
 * Ends the member's feed link, or every link of the family with `memberId` null, through `db`, the
 * transaction of the change that ends them; answers how many ended.
 */
export function deleteFeedLinks(db: Db, familyId: string, memberId: string | null): number {
  return db
    .delete(calendarFeedLinks)
    .where(
      memberId === null ? eq(calendarFeedLinks.familyId, familyId) : ofMember(familyId, memberId),
    )
    .run().changes;
}

function linkOf(row: FeedLinkRow): FeedLink {
  return {
    id: row.id,
    familyId: row.familyId,
    memberId: row.memberId,
    secretHash: row.secretHash,
    onlyTakingPart: row.onlyTakingPart,
    createdAt: row.createdAt,
    lastFetchedAt: row.lastFetchedAt,
  };
}

function ofMember(familyId: string, memberId: string) {
  return and(eq(calendarFeedLinks.familyId, familyId), eq(calendarFeedLinks.memberId, memberId));
}
