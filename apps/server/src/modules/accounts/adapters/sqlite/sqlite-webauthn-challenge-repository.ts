import { and, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type {
  WebauthnChallenge,
  WebauthnChallengeKey,
  WebauthnChallengePurpose,
} from "../../domain/sign-in-methods.ts";
import type { WebauthnChallengeRepository } from "../../ports/second-factor-repository.ts";
import { webauthnChallenges } from "./schema.ts";

export class SqliteWebauthnChallengeRepository implements WebauthnChallengeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(challenge: WebauthnChallenge): void {
    this.#db.insert(webauthnChallenges).values(challenge).run();
  }

  use(
    familyId: string,
    key: WebauthnChallengeKey,
    purpose: WebauthnChallengePurpose,
    now: Date,
  ): WebauthnChallenge | undefined {
    // One statement decides, so two finishes racing with the same challenge can't both use it.
    return this.#db
      .update(webauthnChallenges)
      .set({ usedAt: now })
      .where(
        and(
          eq(webauthnChallenges.familyId, familyId),
          "challengeId" in key
            ? eq(webauthnChallenges.id, key.challengeId)
            : eq(webauthnChallenges.challenge, key.signedChallenge),
          eq(webauthnChallenges.purpose, purpose),
          isNull(webauthnChallenges.usedAt),
          gt(webauthnChallenges.expiresAt, now),
        ),
      )
      .returning()
      .get();
  }

  removeAllForMember(familyId: string, memberId: string): void {
    this.#db
      .delete(webauthnChallenges)
      .where(
        and(eq(webauthnChallenges.familyId, familyId), eq(webauthnChallenges.memberId, memberId)),
      )
      .run();
  }

  removeExpired(familyId: string, now: Date): number {
    return this.#db
      .delete(webauthnChallenges)
      .where(
        and(
          eq(webauthnChallenges.familyId, familyId),
          or(lte(webauthnChallenges.expiresAt, now), isNotNull(webauthnChallenges.usedAt)),
        ),
      )
      .run().changes;
  }
}
