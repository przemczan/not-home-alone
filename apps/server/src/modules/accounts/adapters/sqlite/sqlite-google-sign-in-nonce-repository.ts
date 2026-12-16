import { and, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { GoogleSignInNonce } from "../../domain/google-sign-in-nonce.ts";
import type { GoogleSignInNonceRepository } from "../../ports/google-sign-in-nonce-repository.ts";
import { googleSignInNonces } from "./schema.ts";

export class SqliteGoogleSignInNonceRepository implements GoogleSignInNonceRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(nonce: GoogleSignInNonce): void {
    this.#db
      .insert(googleSignInNonces)
      .values({ ...nonce, nonceHash: Buffer.from(nonce.nonceHash) })
      .run();
  }

  use(familyId: string, nonceHash: Uint8Array, now: Date): boolean {
    // One statement decides, so two sign-ins with the same nonce can't both pass.
    const result = this.#db
      .update(googleSignInNonces)
      .set({ usedAt: now })
      .where(
        and(
          eq(googleSignInNonces.familyId, familyId),
          eq(googleSignInNonces.nonceHash, Buffer.from(nonceHash)),
          isNull(googleSignInNonces.usedAt),
          gt(googleSignInNonces.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }

  removeEnded(familyId: string, now: Date): number {
    return this.#db
      .delete(googleSignInNonces)
      .where(
        and(
          eq(googleSignInNonces.familyId, familyId),
          or(isNotNull(googleSignInNonces.usedAt), lte(googleSignInNonces.expiresAt, now)),
        ),
      )
      .run().changes;
  }
}
