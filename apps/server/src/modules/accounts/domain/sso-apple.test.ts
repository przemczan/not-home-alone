import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appleKeyOfChange, appleKeyOfNewProvider, applePrivateKeyRefusal } from "./sso-apple.ts";
import type { AppleKey } from "./sso.ts";

function ecKeyPem(namedCurve: string): string {
  return generateKeyPairSync("ec", { namedCurve })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
}

const P256 = ecKeyPem("P-256");
const P384 = ecKeyPem("P-384");
const RSA = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();
const KEY: AppleKey = { teamId: "TEAM123456", keyId: "KEY1234567" };
const apple = { kind: "apple", appleKey: KEY } as const;

describe("applePrivateKeyRefusal", () => {
  it("takes a P-256 private key in PEM, as Apple's .p8 file holds it", () => {
    expect(applePrivateKeyRefusal(P256)).toBeNull();
  });

  it("refuses another curve, another kind of key, a public key and what isn't a key", () => {
    const publicKey = generateKeyPairSync("ec", { namedCurve: "P-256" })
      .publicKey.export({ type: "spki", format: "pem" })
      .toString();
    for (const pem of [P384, RSA, publicKey, "not a key", ""]) {
      expect(applePrivateKeyRefusal(pem)).toEqual(expect.any(String));
    }
  });
});

describe("appleKeyOfNewProvider", () => {
  it("gives an Apple provider its team and key once its private key is a P-256 one", () => {
    expect(appleKeyOfNewProvider("apple", { appleKey: KEY, clientSecret: P256 })).toEqual({
      appleKey: KEY,
    });
    expect(appleKeyOfNewProvider("apple", { appleKey: KEY, clientSecret: P384 })).toHaveProperty(
      "refusal",
    );
    expect(appleKeyOfNewProvider("apple", { clientSecret: P256 })).toHaveProperty("refusal");
  });

  it("gives the other kinds none, and refuses one given them", () => {
    expect(appleKeyOfNewProvider("oidc", { clientSecret: "secret" })).toEqual({ appleKey: null });
    expect(appleKeyOfNewProvider("google", { appleKey: KEY, clientSecret: P256 })).toHaveProperty(
      "refusal",
    );
  });
});

describe("appleKeyOfChange", () => {
  it("keeps the team and key when the change leaves them out", () => {
    expect(appleKeyOfChange(apple, {})).toEqual({
      appleKey: KEY,
      teamIdChanged: false,
      keyIdChanged: false,
    });
    expect(appleKeyOfChange(apple, { appleKey: KEY, clientSecret: P256 })).toEqual({
      appleKey: KEY,
      teamIdChanged: false,
      keyIdChanged: false,
    });
  });

  it("says when the Team ID changes, which the caller locks while sign-ins are linked", () => {
    const appleKey = { ...KEY, teamId: "TEAM654321" };
    expect(appleKeyOfChange(apple, { appleKey })).toEqual({
      appleKey,
      teamIdChanged: true,
      keyIdChanged: false,
    });
  });

  it("takes a new Key ID only with its private key, a P-256 one", () => {
    const appleKey = { ...KEY, keyId: "NEWKEY1234" };
    expect(appleKeyOfChange(apple, { appleKey })).toHaveProperty("refusal");
    expect(appleKeyOfChange(apple, { appleKey, clientSecret: P384 })).toHaveProperty("refusal");
    expect(appleKeyOfChange(apple, { appleKey, clientSecret: P256 })).toEqual({
      appleKey,
      teamIdChanged: false,
      keyIdChanged: true,
    });
  });

  it("refuses a new private key that isn't a P-256 one for the same key", () => {
    expect(appleKeyOfChange(apple, { clientSecret: RSA })).toHaveProperty("refusal");
  });

  it("leaves another kind's client secret alone, and refuses it a team and key", () => {
    const oidc = { kind: "oidc", appleKey: null } as const;
    expect(appleKeyOfChange(oidc, { clientSecret: "new-secret" })).toEqual({
      appleKey: null,
      teamIdChanged: false,
      keyIdChanged: false,
    });
    expect(appleKeyOfChange(oidc, { appleKey: KEY })).toHaveProperty("refusal");
  });
});
