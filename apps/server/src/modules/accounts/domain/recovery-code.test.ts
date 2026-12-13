import { describe, expect, it } from "vitest";
import { newRecoveryCodes, normalizeRecoveryCode, RECOVERY_CODE_COUNT } from "./recovery-code.ts";

describe("newRecoveryCodes", () => {
  it("makes 10 different codes of two groups of 5 lowercase base32 characters", () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
    for (const code of codes) expect(code).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
  });
});

describe("normalizeRecoveryCode", () => {
  it.each([
    ["abcde-fghij", "abcde-fghij"],
    ["ABCDE-FGHIJ", "abcde-fghij"],
    ["abcdefghij", "abcde-fghij"],
    [" abcde fghij ", "abcde-fghij"],
  ])("reads %j as it is stored", (typed, stored) => {
    expect(normalizeRecoveryCode(typed)).toBe(stored);
  });

  it.each(["abcde-fghi", "abcde-fghijk", "abcde-fgh1j", "abcde-fgh0j", ""])(
    "refuses %j, which no code could be",
    (typed) => {
      expect(normalizeRecoveryCode(typed)).toBeNull();
    },
  );
});
