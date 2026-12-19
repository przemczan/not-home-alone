import { describe, expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import {
  WEBAUTHN_CHALLENGE_LIFETIME_MS,
  type WebauthnChallenge,
} from "../../domain/sign-in-methods.ts";
import { SqliteWebauthnChallengeRepository } from "./sqlite-webauthn-challenge-repository.ts";

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  database.sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES ('ola', ?, 'ola', 'Ola', 'parent', 0, 0, 'red')",
    )
    .run(familyId);
  const clock = new FakeClock();
  const challenges = new SqliteWebauthnChallengeRepository(database.db);
  let count = 0;
  const add = (overrides: Partial<WebauthnChallenge> = {}): WebauthnChallenge => {
    count += 1;
    const challenge: WebauthnChallenge = {
      id: `challenge-${String(count)}`,
      familyId,
      purpose: "sign-in",
      challenge: `random-${String(count)}`,
      memberId: null,
      sessionId: null,
      setupLinkId: null,
      invitationId: null,
      userHandle: null,
      expiresAt: new Date(clock.now().getTime() + WEBAUTHN_CHALLENGE_LIFETIME_MS),
      usedAt: null,
      ...overrides,
    };
    challenges.add(challenge);
    return challenge;
  };
  return { familyId, clock, challenges, add };
}

describe("SqliteWebauthnChallengeRepository", () => {
  it("answers a challenge once, marked used", () => {
    const { familyId, clock, challenges, add } = setup();
    const added = add({ memberId: "ola", userHandle: Buffer.alloc(32, 1) });

    const used = challenges.use(familyId, { challengeId: added.id }, "sign-in", clock.now());
    expect(used).toEqual({ ...added, usedAt: clock.now() });
    expect(
      challenges.use(familyId, { challengeId: added.id }, "sign-in", clock.now()),
    ).toBeUndefined();
  });

  it("finds a challenge by the challenge itself, as the app names it, once", () => {
    const { familyId, clock, challenges, add } = setup();
    const added = add();

    const key = { signedChallenge: added.challenge };
    expect(challenges.use(familyId, { signedChallenge: "another" }, "sign-in", clock.now())).toBe(
      undefined,
    );
    expect(challenges.use(familyId, key, "register", clock.now())).toBeUndefined();
    expect(challenges.use(familyId, key, "sign-in", clock.now())).toEqual({
      ...added,
      usedAt: clock.now(),
    });
    expect(challenges.use(familyId, key, "sign-in", clock.now())).toBeUndefined();
  });

  it("answers none for another purpose or another family, and leaves it usable", () => {
    const { familyId, clock, challenges, add } = setup();
    const added = add({ purpose: "register" });

    expect(
      challenges.use(familyId, { challengeId: added.id }, "sign-in", clock.now()),
    ).toBeUndefined();
    expect(
      challenges.use("another-family", { challengeId: added.id }, "register", clock.now()),
    ).toBeUndefined();
    expect(
      challenges.use(familyId, { challengeId: added.id }, "register", clock.now()),
    ).toBeDefined();
  });

  it("lives 5 minutes, the very moment excluded", () => {
    const { familyId, clock, challenges, add } = setup();
    const early = add();
    const late = add();

    clock.advance({ ms: WEBAUTHN_CHALLENGE_LIFETIME_MS - 1 });
    expect(
      challenges.use(familyId, { challengeId: early.id }, "sign-in", clock.now()),
    ).toBeDefined();
    clock.advance({ ms: 1 });
    expect(
      challenges.use(familyId, { challengeId: late.id }, "sign-in", clock.now()),
    ).toBeUndefined();
  });

  it("sweeps the challenges used or expired, and a member's own", () => {
    const { familyId, clock, challenges, add } = setup();
    const used = add();
    add({ expiresAt: clock.now() });
    const live = add();
    const members = add({ memberId: "ola" });
    challenges.use(familyId, { challengeId: used.id }, "sign-in", clock.now());

    expect(challenges.removeExpired(familyId, clock.now())).toBe(2);
    challenges.removeAllForMember(familyId, "ola");
    expect(
      challenges.use(familyId, { challengeId: members.id }, "sign-in", clock.now()),
    ).toBeUndefined();
    expect(
      challenges.use(familyId, { challengeId: live.id }, "sign-in", clock.now()),
    ).toBeDefined();
  });
});
