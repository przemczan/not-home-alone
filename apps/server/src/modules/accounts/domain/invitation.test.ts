import { describe, expect, it } from "vitest";
import {
  DEFAULT_INVITATION_LIFETIME_IN_DAYS,
  invitationExpiresAt,
  invitationUrl,
  isUsable,
  normalizeEmail,
  type Invitation,
} from "./invitation.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const createdAt = new Date("2026-03-01T09:00:00.000Z");

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: "invitation",
    familyId: "family",
    tokenHash: new Uint8Array(32),
    role: "child",
    createdBy: "admin",
    createdAt,
    expiresAt: invitationExpiresAt(createdAt, DEFAULT_INVITATION_LIFETIME_IN_DAYS),
    usedAt: null,
    usedByMemberId: null,
    revokedAt: null,
    email: null,
    language: null,
    emailedAt: null,
    ...overrides,
  };
}

describe("invitationExpiresAt", () => {
  it("lasts 1, 7 or 30 days, 7 by default", () => {
    expect(DEFAULT_INVITATION_LIFETIME_IN_DAYS).toBe(7);
    for (const days of [1, 7, 30] as const) {
      expect(invitationExpiresAt(createdAt, days).getTime() - createdAt.getTime()).toBe(
        days * DAY_MS,
      );
    }
  });
});

describe("isUsable", () => {
  const expiresAt = invitation().expiresAt;

  it("is usable while unused, unrevoked and unexpired", () => {
    expect(isUsable(invitation(), createdAt)).toBe(true);
    expect(isUsable(invitation(), new Date(expiresAt.getTime() - 1))).toBe(true);
  });

  it("isn't usable from the moment it expires", () => {
    expect(isUsable(invitation(), expiresAt)).toBe(false);
    expect(isUsable(invitation(), new Date(expiresAt.getTime() + DAY_MS))).toBe(false);
  });

  it("isn't usable once used", () => {
    expect(isUsable(invitation({ usedAt: createdAt, usedByMemberId: "member" }), createdAt)).toBe(
      false,
    );
  });

  it("isn't usable once revoked", () => {
    expect(isUsable(invitation({ revokedAt: createdAt }), createdAt)).toBe(false);
  });
});

describe("invitationUrl", () => {
  it("carries the token in the fragment, which no request sends", () => {
    expect(invitationUrl("https://home.example", "abc")).toBe("https://home.example/join#abc");
  });
});

describe("normalizeEmail", () => {
  it("keeps an address without surrounding spaces, in lower case", () => {
    expect(normalizeEmail("  Ola.Kowalska@Example.COM ")).toBe("ola.kowalska@example.com");
  });
});
