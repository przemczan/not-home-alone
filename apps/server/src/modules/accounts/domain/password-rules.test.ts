import { describe, expect, it } from "vitest";
import { breachedPasswords } from "./breached-passwords.ts";
import { passwordRejections } from "./password-rules.ts";

describe("passwordRejections", () => {
  it("refuses a password under 12 characters", () => {
    expect(passwordRejections("a".repeat(11))).toEqual(["too-short"]);
    expect(passwordRejections("")).toEqual(["too-short"]);
  });

  it("allows 12 and 256 characters", () => {
    expect(passwordRejections("plum-lantern")).toEqual([]);
    expect(passwordRejections(`${"plum-lantern".repeat(21)}plum`)).toEqual([]);
  });

  it("refuses a password over 256 characters", () => {
    expect(passwordRejections(`${"plum-lantern".repeat(21)}plums`)).toEqual(["too-long"]);
  });

  it("refuses a password on the breached list, as the list spells it", () => {
    expect(breachedPasswords.has("password1234")).toBe(true);
    expect(passwordRejections("password1234")).toEqual(["breached"]);
    expect(passwordRejections("blackpanther")).toEqual(["breached"]);
    // Compared case-sensitively.
    expect(passwordRejections("BLACKPANTHER")).toEqual([]);
  });

  it("asks for no composition: a long passphrase of lowercase words is fine", () => {
    expect(passwordRejections("correct horse battery staple")).toEqual([]);
  });

  it("holds only entries of 12 to 256 characters in the breached list", () => {
    for (const entry of breachedPasswords) {
      expect(entry.length).toBeGreaterThanOrEqual(12);
      expect(entry.length).toBeLessThanOrEqual(256);
    }
  });
});
