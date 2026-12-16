import { problemTypes } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { accessRefusal, type RouteAccess } from "./access-guard.ts";
import type { Caller } from "./caller.ts";

const now = new Date("2026-03-01T09:00:00.000Z");
const recent = new Date(now.getTime() + 60_000);
const stale = new Date(now.getTime() - 60_000);

function caller(role: Caller["role"], isAdmin: boolean, recentSignInUntil = recent): Caller {
  return {
    memberId: "member",
    familyId: "family",
    role,
    isAdmin,
    sessionId: "session",
    sessionClient: "browser",
    sharedDevice: false,
    recentSignInUntil,
    passwordChangeRequired: false,
    secondFactorEnrolmentRequired: false,
  };
}

/** A Parent marked admin who has no second factor yet, so acts as a Parent. */
const unenrolledAdmin: Caller = {
  ...caller("parent", false),
  secondFactorEnrolmentRequired: true,
};

const callers = {
  "signed out": null,
  child: caller("child", false),
  parent: caller("parent", false),
  admin: caller("parent", true),
} as const;

/** The problem type refused, or "allowed". */
function decision(route: RouteAccess, who: Caller | null): string {
  const refusal = accessRefusal(route, who, now);
  return refusal === undefined ? "allowed" : `${String(refusal.status)} ${refusal.type}`;
}

const signInRequired = `401 ${problemTypes.signInRequired}`;
const forbidden = `403 ${problemTypes.forbidden}`;

describe("accessRefusal", () => {
  it.each([
    ["public", ["allowed", "allowed", "allowed", "allowed"]],
    ["member", [signInRequired, "allowed", "allowed", "allowed"]],
    ["parent", [signInRequired, forbidden, "allowed", "allowed"]],
    ["admin", [signInRequired, forbidden, forbidden, "allowed"]],
  ] as const)("lets each caller call a %s route or not", (access, expected) => {
    expect(Object.values(callers).map((who) => decision({ access }, who))).toEqual(expected);
  });

  it("asks for a recent sign-in only of a caller the role allows", () => {
    const route: RouteAccess = { access: "parent", recentSignIn: true };
    expect(decision(route, caller("parent", false, recent))).toBe("allowed");
    expect(decision(route, caller("parent", false, stale))).toBe(
      `403 ${problemTypes.recentSignInRequired}`,
    );
    // A Child is refused for the role first, whenever they signed in.
    expect(decision(route, caller("child", false, stale))).toBe(forbidden);
    expect(decision(route, null)).toBe(signInRequired);
  });

  it("counts a recent sign-in as over at the very moment it ends", () => {
    const route: RouteAccess = { access: "member", recentSignIn: true };
    expect(decision(route, caller("child", false, now))).toBe(
      `403 ${problemTypes.recentSignInRequired}`,
    );
    expect(decision(route, caller("child", false, new Date(now.getTime() + 1)))).toBe("allowed");
  });

  it("refuses an admin without a second factor only the admin routes, saying they must enrol", () => {
    expect(decision({ access: "admin" }, unenrolledAdmin)).toBe(
      `403 ${problemTypes.secondFactorEnrolmentRequired}`,
    );
    expect(decision({ access: "parent" }, unenrolledAdmin)).toBe("allowed");
    expect(decision({ access: "member" }, unenrolledAdmin)).toBe("allowed");
  });

  it("ignores how long ago the caller signed in when the route doesn't ask", () => {
    expect(decision({ access: "admin" }, caller("parent", true, stale))).toBe("allowed");
  });
});
