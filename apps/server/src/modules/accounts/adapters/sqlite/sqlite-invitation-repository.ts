import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Invitation } from "../../domain/invitation.ts";
import type { InvitationRepository } from "../../ports/invitation-repository.ts";
import { invitations } from "./schema.ts";

export class SqliteInvitationRepository implements InvitationRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(invitation: Invitation): void {
    this.#db
      .insert(invitations)
      .values({ ...invitation, tokenHash: Buffer.from(invitation.tokenHash) })
      .run();
  }

  findByTokenHash(familyId: string, tokenHash: Uint8Array): Invitation | undefined {
    return this.#db
      .select()
      .from(invitations)
      .where(
        and(eq(invitations.familyId, familyId), eq(invitations.tokenHash, Buffer.from(tokenHash))),
      )
      .get();
  }

  findById(familyId: string, invitationId: string): Invitation | undefined {
    return this.#db
      .select()
      .from(invitations)
      .where(and(eq(invitations.familyId, familyId), eq(invitations.id, invitationId)))
      .get();
  }

  listOpen(familyId: string, now: Date): Invitation[] {
    return this.#db
      .select()
      .from(invitations)
      .where(and(eq(invitations.familyId, familyId), ...openAt(now)))
      .orderBy(desc(invitations.createdAt), desc(invitations.id))
      .all();
  }

  revoke(familyId: string, invitationId: string, now: Date): boolean {
    const result = this.#db
      .update(invitations)
      .set({ revokedAt: now })
      .where(
        and(eq(invitations.familyId, familyId), eq(invitations.id, invitationId), ...openAt(now)),
      )
      .run();
    return result.changes === 1;
  }

  revokeOpenCreatedBy(familyId: string, memberId: string, now: Date): number {
    return this.#db
      .update(invitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(invitations.familyId, familyId),
          eq(invitations.createdBy, memberId),
          ...openAt(now),
        ),
      )
      .run().changes;
  }

  markUsed(familyId: string, invitationId: string, memberId: string, now: Date): boolean {
    const result = this.#db
      .update(invitations)
      .set({ usedAt: now, usedByMemberId: memberId })
      .where(
        and(eq(invitations.familyId, familyId), eq(invitations.id, invitationId), ...openAt(now)),
      )
      .run();
    return result.changes === 1;
  }

  renewToken(
    familyId: string,
    invitationId: string,
    tokenHash: Uint8Array,
    now: Date,
  ): Invitation | undefined {
    return this.#db
      .update(invitations)
      .set({ tokenHash: Buffer.from(tokenHash) })
      .where(
        and(eq(invitations.familyId, familyId), eq(invitations.id, invitationId), ...openAt(now)),
      )
      .returning()
      .get();
  }

  markEmailed(familyId: string, invitationId: string, now: Date): Invitation | undefined {
    return this.#db
      .update(invitations)
      .set({ emailedAt: now })
      .where(and(eq(invitations.familyId, familyId), eq(invitations.id, invitationId)))
      .returning()
      .get();
  }
}

/** The conditions of an invitation still open at `now`, as `isUsable` has them. */
function openAt(now: Date) {
  return [
    isNull(invitations.usedAt),
    isNull(invitations.revokedAt),
    gt(invitations.expiresAt, now),
  ];
}
