import { createHash } from "node:crypto";
import { feedTokenPattern } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { CryptoFeedSecrets } from "./feed-secret.ts";

const secrets = new CryptoFeedSecrets();

describe("CryptoFeedSecrets", () => {
  it("makes a token of a 12-character id and a 43-character secret, keeping its SHA-256", () => {
    const made = secrets.make();

    expect(made.token).toMatch(feedTokenPattern);
    expect(made.id).toMatch(/^[a-z0-9]{12}$/);
    expect(made.token.startsWith(`${made.id}_`)).toBe(true);
    const secret = made.token.slice(made.id.length + 1);
    expect(secret).toHaveLength(43);
    expect(Buffer.from(made.secretHash)).toEqual(createHash("sha256").update(secret).digest());
    expect(secrets.make().token).not.toBe(made.token);
  });

  it("reads a token's id and secret, with .ics after it or not", () => {
    const made = secrets.make();
    const secret = made.token.slice(made.id.length + 1);

    expect(secrets.parse(made.token)).toEqual({ id: made.id, secret });
    expect(secrets.parse(`${made.token}.ics`)).toEqual({ id: made.id, secret });
  });

  it("reads no token of another shape", () => {
    const made = secrets.make();

    expect(secrets.parse("")).toBeUndefined();
    expect(secrets.parse(made.id)).toBeUndefined();
    expect(secrets.parse(made.token.slice(0, -1))).toBeUndefined();
    expect(secrets.parse(`${made.token}x`)).toBeUndefined();
    expect(secrets.parse(made.token.toUpperCase())).toBeUndefined();
    expect(secrets.parse(`${made.token}.ics.ics`)).toBeUndefined();
  });

  it("matches the secret whose hash is kept, and no other", () => {
    const made = secrets.make();
    const parsed = secrets.parse(made.token);
    const other = secrets.parse(secrets.make().token);
    if (parsed === undefined || other === undefined) throw new Error("A made token parses");

    expect(secrets.matches(parsed.secret, made.secretHash)).toBe(true);
    expect(secrets.matches(other.secret, made.secretHash)).toBe(false);
    expect(secrets.matches(`${parsed.secret.slice(0, -1)}A`, made.secretHash)).toBe(
      parsed.secret.endsWith("A"),
    );
    // A hash of another length is no match rather than an error.
    expect(secrets.matches(parsed.secret, made.secretHash.subarray(0, 16))).toBe(false);
  });
});
