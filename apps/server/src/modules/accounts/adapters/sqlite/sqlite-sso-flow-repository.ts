import { and, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SsoFlow } from "../../domain/sso.ts";
import type { SsoFlowRepository } from "../../ports/sso-repository.ts";
import { ssoFlows } from "./schema.ts";

export class SqliteSsoFlowRepository implements SsoFlowRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(flow: SsoFlow): void {
    this.#db.insert(ssoFlows).values(flow).run();
  }

  findByTokenHash(familyId: string, flowTokenHash: Buffer): SsoFlow | undefined {
    return this.#db
      .select()
      .from(ssoFlows)
      .where(and(eq(ssoFlows.familyId, familyId), eq(ssoFlows.flowTokenHash, flowTokenHash)))
      .get();
  }

  use(familyId: string, flowId: string, now: Date): boolean {
    // One statement decides, so two callbacks with the same flow can't both pass.
    const result = this.#db
      .update(ssoFlows)
      .set({ usedAt: now })
      .where(
        and(
          eq(ssoFlows.familyId, familyId),
          eq(ssoFlows.id, flowId),
          isNull(ssoFlows.usedAt),
          gt(ssoFlows.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }

  removeAllForMember(familyId: string, memberId: string): void {
    this.#db
      .delete(ssoFlows)
      .where(and(eq(ssoFlows.familyId, familyId), eq(ssoFlows.memberId, memberId)))
      .run();
  }

  removeEnded(familyId: string, now: Date): number {
    return this.#db
      .delete(ssoFlows)
      .where(
        and(
          eq(ssoFlows.familyId, familyId),
          or(isNotNull(ssoFlows.usedAt), lte(ssoFlows.expiresAt, now)),
        ),
      )
      .run().changes;
  }
}
