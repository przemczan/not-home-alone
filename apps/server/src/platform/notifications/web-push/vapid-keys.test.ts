import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { derivedKey, type SecretKeyPurpose } from "../../sealed-box.ts";
import { deriveVapidKeys } from "./vapid-keys.ts";

const ORIGIN = "https://home.example";

describe("deriveVapidKeys", () => {
  it("derives the same key pair from the same secret key, with the origin as its subject", () => {
    const secretKey = randomBytes(32);
    const first = deriveVapidKeys(secretKey, ORIGIN);
    expect(deriveVapidKeys(Buffer.from(secretKey), ORIGIN)).toEqual(first);
    expect(first.subject).toBe(ORIGIN);
  });

  it("derives a valid P-256 key pair: a 65-byte uncompressed public key of its 32-byte private one", () => {
    for (let index = 0; index < 5; index += 1) {
      const keys = deriveVapidKeys(randomBytes(32), ORIGIN);
      const publicKey = Buffer.from(keys.publicKey, "base64url");
      const privateKey = Buffer.from(keys.privateKey, "base64url");

      expect(publicKey).toHaveLength(65);
      expect(publicKey[0]).toBe(0x04);
      expect(privateKey).toHaveLength(32);
      expect(keys.publicKey).toMatch(/^[A-Za-z0-9_-]+$/);
      const ecdh = createECDH("prime256v1");
      ecdh.setPrivateKey(privateKey);
      expect(ecdh.getPublicKey().equals(publicKey)).toBe(true);
    }
  });

  it("derives another key pair from another secret key", () => {
    const one = deriveVapidKeys(randomBytes(32), ORIGIN);
    const other = deriveVapidKeys(randomBytes(32), ORIGIN);
    expect(other.publicKey).not.toBe(one.publicKey);
    expect(other.privateKey).not.toBe(one.privateKey);
  });

  it("derives a private key none of the other purposes' keys is", () => {
    const secretKey = randomBytes(32);
    const privateKey = Buffer.from(deriveVapidKeys(secretKey, ORIGIN).privateKey, "base64url");
    const others: SecretKeyPurpose[] = [
      "totp-secret",
      "enrolment",
      "recovery-code",
      "sso-client-secret",
      "sso-flow",
    ];
    for (const purpose of others) {
      expect(derivedKey(secretKey, purpose).equals(privateKey), purpose).toBe(false);
    }
    expect(derivedKey(secretKey, "vapid").equals(privateKey)).toBe(true);
  });
});
