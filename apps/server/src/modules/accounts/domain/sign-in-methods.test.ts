import { describe, expect, it } from "vitest";
import {
  adminEnrolmentDue,
  isAdminsLastSecondFactor,
  isChallengeLive,
  isLastSignInMethod,
  isSignCountAcceptable,
  secondStepMethods,
  secondStepRequired,
  type SecondFactorKind,
  type SignInChallenge,
} from "./sign-in-methods.ts";

function factors(...kinds: SecondFactorKind[]): { kind: SecondFactorKind }[] {
  return kinds.map((kind) => ({ kind }));
}

const admin = { isAdmin: true };
const parent = { isAdmin: false };

describe("secondStepRequired", () => {
  it("asks an admin with any second factor, a passkey or an app, and none without", () => {
    expect(secondStepRequired(admin, factors("passkey"))).toBe(true);
    expect(secondStepRequired(admin, factors("totp"))).toBe(true);
    expect(secondStepRequired(admin, factors("totp", "passkey"))).toBe(true);
    expect(secondStepRequired(admin, factors())).toBe(false);
  });

  it("asks anyone else only with an authenticator app: a passkey alone is a sign-in method", () => {
    expect(secondStepRequired(parent, factors("passkey"))).toBe(false);
    expect(secondStepRequired(parent, factors("passkey", "passkey"))).toBe(false);
    expect(secondStepRequired(parent, factors("totp"))).toBe(true);
    expect(secondStepRequired(parent, factors("totp", "passkey"))).toBe(true);
    expect(secondStepRequired(parent, factors())).toBe(false);
  });
});

describe("adminEnrolmentDue", () => {
  it("asks an admin with no second factor for one", () => {
    expect(adminEnrolmentDue(admin, factors(), false)).toBe("add-a-second-factor");
  });

  it("asks an admin whose only passkey came before their admin mark for recovery codes", () => {
    expect(adminEnrolmentDue(admin, factors("passkey"), false)).toBe("save-recovery-codes");
    expect(adminEnrolmentDue(admin, factors("passkey"), true)).toBeNull();
    expect(adminEnrolmentDue(admin, factors("totp"), true)).toBeNull();
  });

  it("asks nothing of a member who isn't an admin", () => {
    expect(adminEnrolmentDue(parent, factors(), false)).toBeNull();
    expect(adminEnrolmentDue(parent, factors("passkey"), false)).toBeNull();
  });
});

describe("secondStepMethods", () => {
  it("offers the member's kinds of factor, and recovery codes while any exist", () => {
    expect(secondStepMethods(factors("passkey", "totp", "passkey"), true)).toEqual([
      "totp",
      "passkey",
      "recovery-code",
    ]);
    expect(secondStepMethods(factors("passkey"), false)).toEqual(["passkey"]);
  });
});

describe("isSignCountAcceptable", () => {
  it("wants the counter to move on", () => {
    expect(isSignCountAcceptable(5, 6)).toBe(true);
    expect(isSignCountAcceptable(5, 5)).toBe(false);
    expect(isSignCountAcceptable(5, 4)).toBe(false);
    expect(isSignCountAcceptable(5, 0)).toBe(false);
  });

  it("lets a passkey that keeps no counter answer 0 every time", () => {
    expect(isSignCountAcceptable(0, 0)).toBe(true);
    expect(isSignCountAcceptable(0, 1)).toBe(true);
  });
});

describe("isLastSignInMethod", () => {
  it("keeps a password that is the only way of signing in", () => {
    expect(isLastSignInMethod({ password: true, others: 0 }, "password")).toBe(true);
  });

  it("lets a password go while another way is left", () => {
    expect(isLastSignInMethod({ password: true, others: 1 }, "password")).toBe(false);
  });

  it("keeps a passkey that is the only way left, and lets one of two go", () => {
    expect(isLastSignInMethod({ password: false, others: 1 }, "passkey")).toBe(true);
    expect(isLastSignInMethod({ password: false, others: 2 }, "passkey")).toBe(false);
    expect(isLastSignInMethod({ password: true, others: 1 }, "passkey")).toBe(false);
  });

  it("finds no password to keep when the member has none", () => {
    expect(isLastSignInMethod({ password: false, others: 1 }, "password")).toBe(false);
  });
});

describe("isAdminsLastSecondFactor", () => {
  it("keeps an admin's last second factor only", () => {
    expect(isAdminsLastSecondFactor(true, 1)).toBe(true);
    expect(isAdminsLastSecondFactor(true, 2)).toBe(false);
  });

  it("lets anyone else remove their last one", () => {
    expect(isAdminsLastSecondFactor(false, 1)).toBe(false);
  });
});

function challenge(expiresAt: Date, failedAttempts: number): SignInChallenge {
  return {
    id: "challenge",
    familyId: "family",
    memberId: "member",
    tokenHash: Buffer.alloc(32),
    sharedDevice: false,
    expiresAt,
    failedAttempts,
    ssoProviderId: null,
  };
}

describe("isChallengeLive", () => {
  const now = new Date("2026-03-01T09:00:00.000Z");

  it("lives until it expires, the very moment excluded", () => {
    expect(isChallengeLive(challenge(new Date(now.getTime() + 1), 0), now)).toBe(true);
    expect(isChallengeLive(challenge(now, 0), now)).toBe(false);
  });

  it("is void after 5 wrong codes", () => {
    const later = new Date(now.getTime() + 60_000);
    expect(isChallengeLive(challenge(later, 4), now)).toBe(true);
    expect(isChallengeLive(challenge(later, 5), now)).toBe(false);
  });
});
