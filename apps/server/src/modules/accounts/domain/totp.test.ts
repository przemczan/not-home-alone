import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  matchingTotpStep,
  otpauthUri,
  totpCode,
  totpStep,
} from "./totp.ts";

/** RFC 6238's SHA-1 test secret. */
const RFC_SECRET = Buffer.from("12345678901234567890", "ascii");

const at = (seconds: number): Date => new Date(seconds * 1000);

describe("totpCode", () => {
  it.each([
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ])("matches RFC 6238's SHA-1 vector at %i s, cut to its last 6 digits", (seconds, eight) => {
    expect(totpCode(RFC_SECRET, totpStep(at(seconds)))).toBe(eight.slice(-6));
  });
});

describe("matchingTotpStep", () => {
  const now = at(1111111111);
  const step = totpStep(now);

  it("accepts the code of now, and of the step before or after", () => {
    for (const offset of [-1, 0, 1]) {
      expect(matchingTotpStep(RFC_SECRET, totpCode(RFC_SECRET, step + offset), now, null)).toBe(
        step + offset,
      );
    }
  });

  it("refuses a code two steps away", () => {
    expect(matchingTotpStep(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now, null)).toBeNull();
    expect(matchingTotpStep(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now, null)).toBeNull();
  });

  it("refuses a code replayed, or of a step before the last one used", () => {
    const code = totpCode(RFC_SECRET, step);
    expect(matchingTotpStep(RFC_SECRET, code, now, step)).toBeNull();
    expect(matchingTotpStep(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, step)).toBeNull();
    expect(matchingTotpStep(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, step)).toBe(step + 1);
  });

  it("forgives spaces, and refuses anything but 6 digits", () => {
    const code = totpCode(RFC_SECRET, step);
    expect(matchingTotpStep(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now, null)).toBe(
      step,
    );
    expect(matchingTotpStep(RFC_SECRET, code.slice(1), now, null)).toBeNull();
    expect(matchingTotpStep(RFC_SECRET, "abcdef", now, null)).toBeNull();
  });
});

describe("base32", () => {
  it("encodes RFC 4648's vectors without padding, and decodes them in any case", () => {
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Decode("mzxw 6ytb oi======").toString()).toBe("foobar");
  });

  it("round-trips a secret", () => {
    expect(base32Decode(base32Encode(RFC_SECRET))).toEqual(RFC_SECRET);
  });
});

describe("otpauthUri", () => {
  it("names the issuer and account, with the parameters every app reads", () => {
    const uri = new URL(
      otpauthUri({ secret: RFC_SECRET, issuer: "NotHomeAlone", accountName: "ola" }),
    );
    expect(`${uri.protocol}//${uri.host}`).toBe("otpauth://totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/NotHomeAlone:ola");
    expect(Object.fromEntries(uri.searchParams)).toEqual({
      secret: base32Encode(RFC_SECRET),
      issuer: "NotHomeAlone",
      algorithm: "SHA1",
      digits: "6",
      period: "30",
    });
  });
});
