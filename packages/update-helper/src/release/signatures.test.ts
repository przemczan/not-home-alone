import { describe, expect, it } from "vitest";
import { newTestKey, signatureLines } from "../test-support/keys.ts";
import { parseSignatures, SignatureError, verifySums } from "./signatures.ts";

const SUMS = Buffer.from(`${"a".repeat(64)}  nothomealone-1.2.3-linux-x64.tar.gz\n`);
const active = newTestKey();
const backup = newTestKey();
const stranger = newTestKey();

describe("parseSignatures", () => {
  it("reads one line per key", () => {
    expect(
      parseSignatures(signatureLines(SUMS, [active, backup])).map((line) => line.keyId),
    ).toEqual([active.id, backup.id]);
  });

  it("takes 1 to 4 lines, no more", () => {
    const five = [active, backup, stranger, newTestKey(), newTestKey()];

    expect(parseSignatures(signatureLines(SUMS, five.slice(0, 4)))).toHaveLength(4);
    expect(() => parseSignatures(signatureLines(SUMS, five))).toThrow("holds 5 lines, at most 4");
    expect(() => parseSignatures("")).toThrow(SignatureError);
  });

  it.each([
    ["no final newline", (text: string) => text.slice(0, -1)],
    ["another algorithm", (text: string) => text.replace("ed25519", "rsa")],
    ["an upper-case key id", (text: string) => text.replace(active.id, active.id.toUpperCase())],
    ["a short signature", (text: string) => text.replace(/[A-Za-z0-9+/]{4}==\n$/, "==\n")],
    ["a blank line", (text: string) => `${text}\n`],
    ["a carriage return", (text: string) => text.replace("\n", "\r\n")],
  ])("refuses %s", (_case, change) => {
    expect(() => parseSignatures(change(signatureLines(SUMS, [active])))).toThrow(SignatureError);
  });

  it("refuses a key signing twice", () => {
    const line = signatureLines(SUMS, [active]);

    expect(() => parseSignatures(`${line}${line}`)).toThrow("signs with a key twice");
  });
});

describe("verifySums", () => {
  it("accepts a signature by a pinned key", () => {
    expect(verifySums(SUMS, signatureLines(SUMS, [active]), [active, backup])).toEqual([active.id]);
  });

  it("skips the lines of keys that aren't pinned", () => {
    expect(verifySums(SUMS, signatureLines(SUMS, [stranger, active]), [active])).toEqual([
      active.id,
    ]);
  });

  it("names every pinned key that verifies", () => {
    expect(verifySums(SUMS, signatureLines(SUMS, [active, backup]), [active, backup])).toEqual([
      active.id,
      backup.id,
    ]);
  });

  it("fails when a pinned key's line doesn't verify, even beside a good one", () => {
    const forged = signatureLines(SUMS, [active]).replace(active.id, backup.id);

    expect(() =>
      verifySums(SUMS, `${signatureLines(SUMS, [active])}${forged}`, [active, backup]),
    ).toThrow(`The signature by ${backup.id} doesn't verify`);
  });

  it("fails with no line by a pinned key", () => {
    expect(() => verifySums(SUMS, signatureLines(SUMS, [stranger]), [active])).toThrow(
      "holds no signature by a pinned key",
    );
  });

  it("fails with no key pinned", () => {
    expect(() => verifySums(SUMS, signatureLines(SUMS, [active]), [])).toThrow(SignatureError);
  });

  it("fails when SHA256SUMS changed by one byte", () => {
    const changed = Buffer.from(SUMS);
    changed[0] = "b".charCodeAt(0);

    expect(() => verifySums(changed, signatureLines(SUMS, [active]), [active])).toThrow(
      `The signature by ${active.id} doesn't verify`,
    );
  });
});
