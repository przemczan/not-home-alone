import { describe, expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { APP_SIGN_IN_CODE_LIFETIME_MS, type AppSignInCode } from "../../domain/app-sign-in-code.ts";
import { SqliteAppSignInCodeRepository } from "./sqlite-app-sign-in-code-repository.ts";
import { SqliteSessionRepository } from "./sqlite-session-repository.ts";

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  database.sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES ('ola', ?, 'ola', 'Ola', 'parent', 0, 0, 'red')",
    )
    .run(familyId);
  const clock = new FakeClock();
  const codes = new SqliteAppSignInCodeRepository(database.db);
  const sessions = new SqliteSessionRepository(database.db);
  let count = 0;
  const add = (): AppSignInCode => {
    count += 1;
    const now = clock.now();
    const code: AppSignInCode = {
      id: `code-${String(count)}`,
      familyId,
      memberId: "ola",
      codeHash: new Uint8Array([count]),
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      redirectUri: "https://app.example.test/sign-in",
      createdAt: now,
      expiresAt: new Date(now.getTime() + APP_SIGN_IN_CODE_LIFETIME_MS),
      usedAt: null,
      sessionId: null,
      ip: "203.0.113.1",
      userAgent: "Firefox",
    };
    codes.add(code);
    return code;
  };
  const addSession = (id: string): void => {
    const now = clock.now();
    sessions.add({
      id,
      familyId,
      memberId: "ola",
      tokenHash: new Uint8Array([200]),
      createdAt: now,
      lastUsedAt: now,
      recentSignInAt: now,
      sharedDevice: false,
      client: "app",
      userAgent: null,
      ip: null,
    });
  };
  return { familyId, clock, codes, sessions, add, addSession };
}

describe("SqliteAppSignInCodeRepository", () => {
  it("finds a code by its hash, never another family's", () => {
    const { familyId, codes, add } = setup();
    const code = add();
    expect(codes.findByCodeHash(familyId, code.codeHash)).toEqual({
      ...code,
      codeHash: Buffer.from(code.codeHash),
    });
    expect(codes.findByCodeHash("another-family", code.codeHash)).toBeUndefined();
    expect(codes.findByCodeHash(familyId, new Uint8Array([99]))).toBeUndefined();
  });

  it("uses a code once, and only before it expires", () => {
    const { familyId, clock, codes, add } = setup();
    const code = add();
    expect(codes.use(familyId, code.id, clock.now())).toBe(true);
    expect(codes.use(familyId, code.id, clock.now())).toBe(false);
    expect(codes.findByCodeHash(familyId, code.codeHash)?.usedAt).toEqual(clock.now());

    const late = add();
    clock.advance({ ms: APP_SIGN_IN_CODE_LIFETIME_MS });
    expect(codes.use(familyId, late.id, clock.now())).toBe(false);
  });

  it("names the session its swap started, until that session is removed", () => {
    const { familyId, codes, sessions, add, addSession } = setup();
    const code = add();
    addSession("app-session");
    codes.setSession(familyId, code.id, "app-session");
    expect(codes.findByCodeHash(familyId, code.codeHash)?.sessionId).toBe("app-session");
    sessions.remove(familyId, "app-session");
    expect(codes.findByCodeHash(familyId, code.codeHash)?.sessionId).toBeNull();
  });

  it("removes the codes that expired, used or not", () => {
    const { familyId, clock, codes, add } = setup();
    const used = add();
    codes.use(familyId, used.id, clock.now());
    add();
    clock.advance({ ms: APP_SIGN_IN_CODE_LIFETIME_MS - 1 });
    const live = add();
    expect(codes.removeExpired(familyId, clock.now())).toBe(0);
    clock.advance({ ms: 1 });
    expect(codes.removeExpired(familyId, clock.now())).toBe(2);
    expect(codes.findByCodeHash(familyId, live.codeHash)).toBeDefined();
  });
});
