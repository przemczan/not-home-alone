import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SetupLink, SetupLinkPurpose } from "../../domain/setup-link.ts";
import type { SetupLinkRepository } from "../../ports/setup-link-repository.ts";
import { setupLinks } from "./schema.ts";

export class SqliteSetupLinkRepository implements SetupLinkRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(link: SetupLink): void {
    this.#db
      .insert(setupLinks)
      .values({ ...link, tokenHash: Buffer.from(link.tokenHash) })
      .run();
  }

  findByTokenHash(familyId: string, tokenHash: Uint8Array): SetupLink | undefined {
    return this.#db
      .select()
      .from(setupLinks)
      .where(
        and(eq(setupLinks.familyId, familyId), eq(setupLinks.tokenHash, Buffer.from(tokenHash))),
      )
      .get();
  }

  removeUnused(familyId: string, purpose: SetupLinkPurpose, memberId: string | null): void {
    this.#db
      .delete(setupLinks)
      .where(
        and(
          eq(setupLinks.familyId, familyId),
          eq(setupLinks.purpose, purpose),
          memberId === null ? isNull(setupLinks.memberId) : eq(setupLinks.memberId, memberId),
          isNull(setupLinks.usedAt),
        ),
      )
      .run();
  }

  markUsed(familyId: string, linkId: string, now: Date): boolean {
    const result = this.#db
      .update(setupLinks)
      .set({ usedAt: now })
      .where(
        and(
          eq(setupLinks.familyId, familyId),
          eq(setupLinks.id, linkId),
          isNull(setupLinks.usedAt),
          gt(setupLinks.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }
}
