import { describe, expect, it } from "vitest";
import type { Session } from "@nothomealone/contracts";
import { guardRedirect } from "./guard.ts";
import { safeNextPath } from "./safe-path.ts";

const signedIn: Session = {
  signedIn: true,
  member: {
    id: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
    username: "anna",
    displayName: "Anna",
    role: "parent",
    isAdmin: true,
    language: null,
    colour: "teal",
    customColour: null,
    avatarUrl: null,
    passwordChangeRequired: false,
    secondFactorEnrolmentRequired: false,
    recoveryCodesRequired: false,
  },
  sharedDevice: false,
  recentSignInUntil: "2026-12-12T10:00:00.000Z",
  family: { name: null, timeZone: "Europe/Warsaw" },
};

describe("guardRedirect", () => {
  it("leads every page to set-up while the first admin is missing", () => {
    const session: Session = { signedIn: false, needsSetup: true, secondFactorPending: null };
    expect(guardRedirect(session, "/", "/")).toEqual({ to: "/setup" });
    expect(guardRedirect(session, "/sign-in", "/sign-in")).toEqual({ to: "/setup" });
    expect(guardRedirect(session, "/setup", "/setup")).toBeUndefined();
  });

  it("leads a signed-out caller to sign-in, coming back to the page", () => {
    const session: Session = { signedIn: false, needsSetup: false, secondFactorPending: null };
    expect(guardRedirect(session, "/members", "/members?tab=1")).toEqual({
      to: "/sign-in",
      next: "/members?tab=1",
    });
    expect(guardRedirect(session, "/", "/")).toEqual({ to: "/sign-in", next: undefined });
    const appSignIn =
      "/app-sign-in?redirect_uri=https%3A%2F%2Fapp.example.test%2Fsign-in&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256&state=xyz";
    expect(guardRedirect(session, "/app-sign-in", appSignIn)).toEqual({
      to: "/sign-in",
      next: appSignIn,
    });
    expect(safeNextPath(appSignIn)).toBe(appSignIn);
    expect(guardRedirect(session, "/sign-in", "/sign-in")).toBeUndefined();
    expect(guardRedirect(session, "/setup", "/setup")).toBeUndefined();
    expect(guardRedirect(session, "/join", "/join")).toBeUndefined();
    expect(guardRedirect(session, "/confirm-email", "/confirm-email")).toBeUndefined();
    expect(guardRedirect(session, "/account/new-password", "/account/new-password")).toEqual({
      to: "/sign-in",
      next: "/account/new-password",
    });
  });

  it("keeps a member signed in with a one-time password on the page that replaces it", () => {
    const session: Session = {
      ...signedIn,
      member: { ...signedIn.member, passwordChangeRequired: true },
    };
    for (const path of ["/", "/members", "/account/sessions", "/join", "/setup"]) {
      expect(guardRedirect(session, path, path)).toEqual({ to: "/account/new-password" });
    }
    expect(
      guardRedirect(session, "/account/new-password", "/account/new-password"),
    ).toBeUndefined();
  });

  it("lets a signed-in member anywhere", () => {
    expect(guardRedirect(signedIn, "/members", "/members")).toBeUndefined();
    expect(guardRedirect(signedIn, "/setup", "/setup")).toBeUndefined();
  });
});

describe("safeNextPath", () => {
  it.each(["/", "/members", "/members?tab=1#top"])("keeps the app's own path %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });

  it.each([
    undefined,
    "",
    "members",
    "//elsewhere.example",
    "/\\elsewhere.example",
    "/\t/elsewhere.example",
    "https://elsewhere.example/",
    "javascript:alert(1)",
  ])("leads %j to the home page instead", (next) => {
    expect(safeNextPath(next)).toBe("/");
  });
});
