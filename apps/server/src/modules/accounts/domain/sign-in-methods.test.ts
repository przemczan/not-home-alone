import { describe, expect, it } from "vitest";
import {
  isAdminsLastSecondFactor,
  isChallengeLive,
  isLastSignInMethod,
  type SignInChallenge,
} from "./sign-in-methods.ts";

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
