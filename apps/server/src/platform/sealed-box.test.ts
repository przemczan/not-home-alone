import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { KeyedHash, SealedBox } from "./sealed-box.ts";

const secretKey = randomBytes(32);
const plain = Buffer.from("a TOTP secret, 20 b.");

describe("SealedBox", () => {
  it("opens what it sealed, in the same context", () => {
    const box = new SealedBox(secretKey, "totp-secret");
    const sealed = box.seal(plain, "member:1");
    expect(sealed.includes(plain)).toBe(false);
    expect(box.open(sealed, "member:1")).toEqual(plain);
  });

  it("seals the same value differently each time", () => {
    const box = new SealedBox(secretKey, "totp-secret");
    expect(box.seal(plain, "member:1")).not.toEqual(box.seal(plain, "member:1"));
  });

  it("opens nothing changed by a single bit", () => {
    const box = new SealedBox(secretKey, "totp-secret");
    const sealed = box.seal(plain, "member:1");
    for (const index of [0, 1, 13, sealed.length - 1]) {
      const tampered = Buffer.from(sealed);
      tampered[index] = (tampered[index] ?? 0) ^ 1;
      expect(box.open(tampered, "member:1"), `byte ${String(index)}`).toBeNull();
    }
    expect(box.open(sealed.subarray(0, 20), "member:1")).toBeNull();
  });

  it("opens nothing in another context, for another purpose or under another key", () => {
    const sealed = new SealedBox(secretKey, "totp-secret").seal(plain, "member:1");
    expect(new SealedBox(secretKey, "totp-secret").open(sealed, "member:2")).toBeNull();
    expect(new SealedBox(secretKey, "enrolment").open(sealed, "member:1")).toBeNull();
    expect(new SealedBox(randomBytes(32), "totp-secret").open(sealed, "member:1")).toBeNull();
  });
});

describe("KeyedHash", () => {
  it("answers the same MAC for the same value and key, another under another key", () => {
    const hash = new KeyedHash(secretKey, "recovery-code");
    expect(hash.hashOf("abcde-fghij")).toEqual(hash.hashOf("abcde-fghij"));
    expect(hash.hashOf("abcde-fghij")).not.toEqual(hash.hashOf("abcde-fghik"));
    expect(new KeyedHash(randomBytes(32), "recovery-code").hashOf("abcde-fghij")).not.toEqual(
      hash.hashOf("abcde-fghij"),
    );
  });
});
