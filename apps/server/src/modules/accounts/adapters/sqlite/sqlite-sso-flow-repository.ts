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

  findAwaitingPost(
    familyId: string,
    providerId: string,
    state: string,
    now: Date,
  ): SsoFlow | undefined {
    return this.#db
      .select()
      .from(ssoFlows)
      .where(
        and(
          eq(ssoFlows.familyId, familyId),
          eq(ssoFlows.providerId, providerId),
          eq(ssoFlows.state, state),
          isNull(ssoFlows.usedAt),
          isNull(ssoFlows.postedReferenceHash),
          gt(ssoFlows.expiresAt, now),
        ),
      )
      .get();
  }

  keepPosted(
    familyId: string,
    flowId: string,
    posted: { readonly callbackSealed: Buffer; readonly referenceHash: Buffer },
    now: Date,
  ): boolean {
    // One statement decides, so two posts for the same flow can't both be kept.
    const result = this.#db
      .update(ssoFlows)
      .set({
        postedCallbackSealed: posted.callbackSealed,
        postedReferenceHash: posted.referenceHash,
      })
      .where(
        and(
          eq(ssoFlows.familyId, familyId),
          eq(ssoFlows.id, flowId),
          isNull(ssoFlows.usedAt),
          isNull(ssoFlows.postedReferenceHash),
          gt(ssoFlows.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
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
