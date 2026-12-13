import { describe, expect, it } from "vitest";
import { AuthenticatorApp, base32Decode, totpCode, totpStep } from "./totp.ts";

/** RFC 6238 Appendix B's SHA-1 secret, "12345678901234567890", as a setup key. */
const RFC_SETUP_KEY = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("totpCode", () => {
  it("answers RFC 6238's SHA-1 test values, cut to 6 digits", () => {
    const secret = base32Decode(RFC_SETUP_KEY);
    expect(secret.toString("ascii")).toBe("12345678901234567890");
    expect(totpCode(secret, totpStep(59_000))).toBe("287082");
    expect(totpCode(secret, totpStep(1_111_111_109_000))).toBe("081804");
    expect(totpCode(secret, totpStep(2_000_000_000_000))).toBe("279037");
  });

  it("reads a setup key in any case, with spaces and padding", () => {
    expect(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq==")).toEqual(
      base32Decode(RFC_SETUP_KEY),
    );
    expect(() => base32Decode("GEZ1")).toThrow(/base32/);
  });
});

describe("AuthenticatorApp", () => {
  it("never hands out a step twice, nor one before a step set-up used", async () => {
    const app = new AuthenticatorApp(RFC_SETUP_KEY, () => 59_000);
    app.used(0);
    expect((await app.nextCode()).step).toBe(1);
    // The server takes the step after its own, so this one needs no wait.
    const next = await app.nextCode();
    expect(next).toEqual({ code: totpCode(base32Decode(RFC_SETUP_KEY), 2), step: 2 });
  });
});
