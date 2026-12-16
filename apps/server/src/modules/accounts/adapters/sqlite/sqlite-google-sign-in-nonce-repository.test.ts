import { describe, expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import {
  GOOGLE_SIGN_IN_NONCE_LIFETIME_MS,
  type GoogleSignInNonce,
} from "../../domain/google-sign-in-nonce.ts";
import { SqliteGoogleSignInNonceRepository } from "./sqlite-google-sign-in-nonce-repository.ts";

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const nonces = new SqliteGoogleSignInNonceRepository(database.db);
  let count = 0;
  const add = (): GoogleSignInNonce => {
    count += 1;
    const nonce: GoogleSignInNonce = {
      id: `nonce-${String(count)}`,
      familyId,
      nonceHash: new Uint8Array([count]),
      expiresAt: new Date(clock.now().getTime() + GOOGLE_SIGN_IN_NONCE_LIFETIME_MS),
      usedAt: null,
    };
    nonces.add(nonce);
    return nonce;
  };
  const rowCount = (): number =>
    database.sqlite
      .prepare<[], { n: number }>("SELECT count(*) AS n FROM google_sign_in_nonces")
      .get()?.n ?? 0;
  return { familyId, clock, nonces, add, rowCount };
}

describe("SqliteGoogleSignInNonceRepository", () => {
  it("uses a nonce once, by its hash", () => {
    const { familyId, clock, nonces, add } = setup();
    const nonce = add();
    expect(nonces.use(familyId, new Uint8Array([99]), clock.now())).toBe(false);
    expect(nonces.use(familyId, nonce.nonceHash, clock.now())).toBe(true);
    expect(nonces.use(familyId, nonce.nonceHash, clock.now())).toBe(false);
  });

  it("uses a nonce only before it expires", () => {
    const { familyId, clock, nonces, add } = setup();
    const nonce = add();
    clock.advance({ ms: GOOGLE_SIGN_IN_NONCE_LIFETIME_MS });
    expect(nonces.use(familyId, nonce.nonceHash, clock.now())).toBe(false);
  });

  it("never uses another family's nonce", () => {
    const { clock, nonces, add } = setup();
    const nonce = add();
    expect(nonces.use("another-family", nonce.nonceHash, clock.now())).toBe(false);
  });

  it("removes the nonces used or expired", () => {
    const { familyId, clock, nonces, add, rowCount } = setup();
    const used = add();
    nonces.use(familyId, used.nonceHash, clock.now());
    add();
    clock.advance({ ms: GOOGLE_SIGN_IN_NONCE_LIFETIME_MS - 1 });
    const live = add();
    expect(nonces.removeEnded(familyId, clock.now())).toBe(1);
    clock.advance({ ms: 1 });
    expect(nonces.removeEnded(familyId, clock.now())).toBe(1);
    expect(rowCount()).toBe(1);
    expect(nonces.use(familyId, live.nonceHash, clock.now())).toBe(true);
  });
});
