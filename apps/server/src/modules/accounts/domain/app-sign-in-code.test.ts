import { describe, expect, it } from "vitest";
import {
  APP_SIGN_IN_CODE_LIFETIME_MS,
  appLinkWith,
  codeChallengeOf,
  hasExpired,
  isAllowedRedirectUri,
  verifierMatches,
} from "./app-sign-in-code.ts";

// RFC 7636 Appendix B.
const RFC_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const RFC_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe("PKCE S256", () => {
  it("makes the RFC 7636 challenge from its verifier", () => {
    expect(codeChallengeOf(RFC_VERIFIER)).toBe(RFC_CHALLENGE);
  });

  it("matches only the verifier the challenge was made from", () => {
    expect(verifierMatches(RFC_CHALLENGE, RFC_VERIFIER)).toBe(true);
    expect(verifierMatches(RFC_CHALLENGE, `${RFC_VERIFIER.slice(0, -1)}x`)).toBe(false);
    expect(verifierMatches("short", RFC_VERIFIER)).toBe(false);
  });
});

describe("isAllowedRedirectUri", () => {
  const allowed = ["https://app.example.test/sign-in"];

  it("allows only an exact match", () => {
    expect(isAllowedRedirectUri("https://app.example.test/sign-in", allowed)).toBe(true);
    expect(isAllowedRedirectUri("https://app.example.test/sign-in/", allowed)).toBe(false);
    expect(isAllowedRedirectUri("https://app.example.test/sign-in?x=1", allowed)).toBe(false);
    expect(isAllowedRedirectUri("https://APP.example.test/sign-in", allowed)).toBe(false);
    expect(isAllowedRedirectUri("https://evil.test/sign-in", allowed)).toBe(false);
  });

  it("allows nothing with an empty list", () => {
    expect(isAllowedRedirectUri("https://app.example.test/sign-in", [])).toBe(false);
  });
});

describe("a code's lifetime", () => {
  it("lasts 60 seconds", () => {
    const createdAt = new Date("2026-12-15T10:00:00Z");
    const code = { expiresAt: new Date(createdAt.getTime() + APP_SIGN_IN_CODE_LIFETIME_MS) };
    expect(APP_SIGN_IN_CODE_LIFETIME_MS).toBe(60_000);
    expect(hasExpired(code, new Date(createdAt.getTime() + 59_999))).toBe(false);
    expect(hasExpired(code, new Date(createdAt.getTime() + 60_000))).toBe(true);
  });
});

describe("appLinkWith", () => {
  it("adds the parameters to the app link", () => {
    expect(appLinkWith("https://app.example.test/sign-in", { code: "c", state: "a b" })).toBe(
      "https://app.example.test/sign-in?code=c&state=a+b",
    );
  });
});
