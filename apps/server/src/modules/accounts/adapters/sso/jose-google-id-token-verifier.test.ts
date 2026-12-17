import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { GOOGLE_ISSUER } from "../../domain/sso.ts";
import { SsoExchangeFailedError } from "../../ports/sso-protocol.ts";
import {
  JoseGoogleIdTokenVerifier,
  normalisedGoogleIssuer,
} from "./jose-google-id-token-verifier.ts";

const AUDIENCE = "publisher-web-client.apps.googleusercontent.com";
const NONCE = "a-nonce-of-the-server-0123456789";
const KEY_ID = "google-key-1";

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

let googleKey: PrivateKey;
let otherKey: PrivateKey;
let verifier: JoseGoogleIdTokenVerifier;
const clock = new FakeClock();

beforeAll(async () => {
  const google = await generateKeyPair("RS256");
  googleKey = google.privateKey;
  otherKey = (await generateKeyPair("RS256")).privateKey;
  const jwk = { ...(await exportJWK(google.publicKey)), kid: KEY_ID, alg: "RS256", use: "sig" };
  verifier = new JoseGoogleIdTokenVerifier({ clock, keys: createLocalJWKSet({ keys: [jwk] }) });
});

/** An ID token as Google signs it for the account picker, with `claims` changed. */
function idToken(
  claims: Record<string, unknown> = {},
  key: PrivateKey = googleKey,
): Promise<string> {
  const now = Math.floor(clock.now().getTime() / 1000);
  return new SignJWT({
    iss: "https://accounts.google.com",
    aud: AUDIENCE,
    azp: "android-client.apps.googleusercontent.com",
    sub: "110169484474386276334",
    email: "ola@example.org",
    name: "Ola",
    nonce: NONCE,
    iat: now,
    exp: now + 3600,
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: KEY_ID, typ: "JWT" })
    .sign(key);
}

function verify(token: string): Promise<unknown> {
  return verifier.verify(token, { audience: AUDIENCE, nonce: NONCE });
}

describe("normalisedGoogleIssuer", () => {
  it("answers the issuer Google providers store for both of Google's forms", () => {
    expect(normalisedGoogleIssuer("https://accounts.google.com")).toBe(GOOGLE_ISSUER);
    expect(normalisedGoogleIssuer("accounts.google.com")).toBe(GOOGLE_ISSUER);
  });

  it("refuses any other issuer", () => {
    for (const issuer of [
      undefined,
      "",
      "http://accounts.google.com",
      "https://accounts.google.com/",
      "https://accounts.google.com.evil.example",
      "https://id.example.org",
    ]) {
      expect(normalisedGoogleIssuer(issuer)).toBeNull();
    }
  });
});

describe("JoseGoogleIdTokenVerifier", () => {
  it("answers the identity of a valid token, with Google's issuer as providers store it", async () => {
    expect(await verify(await idToken())).toEqual({
      issuer: GOOGLE_ISSUER,
      subject: "110169484474386276334",
      email: "ola@example.org",
      emailVerified: false,
      name: "Ola",
    });
    expect(await verify(await idToken({ iss: "accounts.google.com" }))).toMatchObject({
      issuer: GOOGLE_ISSUER,
    });
  });

  it("answers whether Google marked the email verified, only when it says true", async () => {
    expect(await verify(await idToken({ email_verified: true }))).toMatchObject({
      email: "ola@example.org",
      emailVerified: true,
    });
    for (const emailVerified of [false, "true", undefined]) {
      expect(await verify(await idToken({ email_verified: emailVerified }))).toMatchObject({
        emailVerified: false,
      });
    }
    const withoutEmail = await verify(await idToken({ email: undefined, email_verified: true }));
    expect(withoutEmail).not.toHaveProperty("email");
    expect(withoutEmail).not.toHaveProperty("emailVerified");
  });

  it("refuses a token for another audience", async () => {
    await expect(verify(await idToken({ aud: "another-client" }))).rejects.toThrow(
      SsoExchangeFailedError,
    );
  });

  it("refuses a token with another nonce, or none", async () => {
    await expect(verify(await idToken({ nonce: "another-nonce" }))).rejects.toThrow(
      SsoExchangeFailedError,
    );
    await expect(verify(await idToken({ nonce: undefined }))).rejects.toThrow(
      SsoExchangeFailedError,
    );
  });

  it("refuses an expired token, past the clock tolerance", async () => {
    const token = await idToken();
    clock.advance({ minutes: 60, ms: 29_000 });
    try {
      await expect(verify(token)).resolves.toBeDefined();
      clock.advance({ ms: 2000 });
      await expect(verify(token)).rejects.toThrow(SsoExchangeFailedError);
    } finally {
      clock.set("2026-03-01T09:00:00.000Z");
    }
  });

  it("refuses a token issued in the future or over an hour ago, past the clock tolerance", async () => {
    const now = Math.floor(clock.now().getTime() / 1000);
    await expect(verify(await idToken({ iat: now + 29 }))).resolves.toBeDefined();
    await expect(verify(await idToken({ iat: now + 31 }))).rejects.toThrow(SsoExchangeFailedError);
    await expect(verify(await idToken({ iat: now - 3629 }))).resolves.toBeDefined();
    await expect(verify(await idToken({ iat: now - 3631 }))).rejects.toThrow(
      SsoExchangeFailedError,
    );
  });

  it("refuses a token without its times or subject", async () => {
    for (const claims of [{ exp: undefined }, { iat: undefined }, { sub: undefined }]) {
      await expect(verify(await idToken(claims))).rejects.toThrow(SsoExchangeFailedError);
    }
  });

  it("refuses a token of another issuer", async () => {
    await expect(verify(await idToken({ iss: "https://id.example.org" }))).rejects.toThrow(
      SsoExchangeFailedError,
    );
  });

  it("refuses a token signed with another key", async () => {
    await expect(verify(await idToken({}, otherKey))).rejects.toThrow(SsoExchangeFailedError);
  });

  it("refuses something that isn't a token", async () => {
    await expect(verify("not-a-token")).rejects.toThrow(SsoExchangeFailedError);
  });
});
