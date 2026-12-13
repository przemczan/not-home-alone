import { and, eq, lte, sql } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SignInChallenge } from "../../domain/sign-in-methods.ts";
import type { SignInChallengeRepository } from "../../ports/second-factor-repository.ts";
import { signInChallenges } from "./schema.ts";

export class SqliteSignInChallengeRepository implements SignInChallengeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(challenge: SignInChallenge): void {
    this.#db.insert(signInChallenges).values(challenge).run();
  }

  findByTokenHash(familyId: string, tokenHash: Buffer): SignInChallenge | undefined {
    return this.#db
      .select()
      .from(signInChallenges)
      .where(
        and(eq(signInChallenges.familyId, familyId), eq(signInChallenges.tokenHash, tokenHash)),
      )
      .get();
  }

  recordFailure(familyId: string, challengeId: string): number {
    // Counted in the statement itself, so failures racing each other all count.
    const row = this.#db
      .update(signInChallenges)
      .set({ failedAttempts: sql`${signInChallenges.failedAttempts} + 1` })
      .where(and(eq(signInChallenges.familyId, familyId), eq(signInChallenges.id, challengeId)))
      .returning({ failedAttempts: signInChallenges.failedAttempts })
      .get();
    return row?.failedAttempts ?? 0;
  }

  remove(familyId: string, challengeId: string): void {
    this.#db
      .delete(signInChallenges)
      .where(and(eq(signInChallenges.familyId, familyId), eq(signInChallenges.id, challengeId)))
      .run();
  }

  removeAllForMember(familyId: string, memberId: string): void {
    this.#db
      .delete(signInChallenges)
      .where(and(eq(signInChallenges.familyId, familyId), eq(signInChallenges.memberId, memberId)))
      .run();
  }

  removeExpired(familyId: string, now: Date): number {
    return this.#db
      .delete(signInChallenges)
      .where(and(eq(signInChallenges.familyId, familyId), lte(signInChallenges.expiresAt, now)))
      .run().changes;
  }
}
