import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatSignatures,
  parseSignatures,
  SignatureError,
  signSums,
  verifySums,
} from "./signing.ts";
import { newTestKey } from "./test-keys.ts";

const SUMS = Buffer.from(`${"a".repeat(64)}  nothomealone-1.2.3-linux-x64.tar.gz\n`);
const active = newTestKey("active");
const backup = newTestKey("backup");
const stranger = newTestKey("active");

function signedBy(...keys: readonly (typeof active)[]): string {
  return formatSignatures(
    signSums(
      SUMS,
      keys.map((key) => key.privateKey),
    ),
  );
}

function hasOpenSsl3(): boolean {
  try {
    return execFileSync("openssl", ["version"], { encoding: "utf8" }).startsWith("OpenSSL 3");
  } catch {
    return false;
  }
}

describe("signSums", () => {
  it("writes one ed25519 line per key", () => {
    const text = signedBy(active, backup);

    expect(text).toMatch(
      new RegExp(
        `^ed25519 ${active.id} [A-Za-z0-9+/]{86}==\\ned25519 ${backup.id} [A-Za-z0-9+/]{86}==\\n$`,
      ),
    );
  });

  it("refuses a key that isn't an ed25519 private key", () => {
    expect(() => signSums(SUMS, [active.publicKey])).toThrow(SignatureError);
  });
});

describe("verifySums", () => {
  it("accepts a signature by a pinned key", () => {
    expect(verifySums(SUMS, signedBy(active), [active, backup])).toEqual([active.id]);
  });

  it("skips a line by a key that isn't pinned", () => {
    expect(verifySums(SUMS, signedBy(stranger, active), [active, backup])).toEqual([active.id]);
  });

  it("fails when a pinned key's line doesn't verify, even beside a good one", () => {
    const forged = signedBy(active).replace(active.id, backup.id);

    expect(() => verifySums(SUMS, `${signedBy(active)}${forged}`, [active, backup])).toThrow(
      `The signature by ${backup.id} doesn't verify`,
    );
  });

  it("fails with no line by a pinned key", () => {
    expect(() => verifySums(SUMS, signedBy(stranger), [active, backup])).toThrow(
      "SHA256SUMS.sig holds no signature by a pinned key",
    );
  });

  it("fails when SHA256SUMS changed by one byte", () => {
    const changed = Buffer.from(SUMS);
    changed[0] = "b".charCodeAt(0);

    expect(() => verifySums(changed, signedBy(active), [active])).toThrow(
      `The signature by ${active.id} doesn't verify`,
    );
  });
});

describe("parseSignatures", () => {
  it("refuses more than 4 lines", () => {
    const five = signedBy(active, backup, stranger, newTestKey(), newTestKey());

    expect(() => parseSignatures(five)).toThrow("SHA256SUMS.sig holds 5 lines, at most 4");
  });

  it.each([
    ["bad base64", `ed25519 ${active.id} ${"!".repeat(86)}==\n`],
    ["a short signature", `ed25519 ${active.id} ${Buffer.alloc(63).toString("base64")}\n`],
    ["a long signature", `ed25519 ${active.id} ${Buffer.alloc(65).toString("base64")}\n`],
    ["another algorithm", `rsa ${active.id} ${Buffer.alloc(64).toString("base64")}\n`],
    [
      "an upper-case id",
      `ed25519 ${active.id.toUpperCase()} ${Buffer.alloc(64).toString("base64")}\n`,
    ],
    ["no final newline", signedBy(active).trimEnd()],
    ["an empty file", ""],
  ])("refuses %s", (_case, text) => {
    expect(() => parseSignatures(text)).toThrow(SignatureError);
  });

  it("refuses a key signing twice", () => {
    expect(() => parseSignatures(signedBy(active, active))).toThrow(
      `SHA256SUMS.sig signs with ${active.id} twice`,
    );
  });
});

describe.runIf(hasOpenSsl3())("OpenSSL", () => {
  it("verifies a signature Node made against the pinned PEM", async () => {
    const folder = await mkdtemp(join(tmpdir(), "nothomealone-openssl-"));
    try {
      const [line] = signedBy(active).split("\n");
      await writeFile(join(folder, "SHA256SUMS"), SUMS);
      await writeFile(join(folder, "key.pem"), active.publicPem);
      await writeFile(join(folder, "signature"), Buffer.from(line?.split(" ")[2] ?? "", "base64"));

      const output = execFileSync(
        "openssl",
        [
          "pkeyutl",
          "-verify",
          "-pubin",
          "-inkey",
          "key.pem",
          "-rawin",
          "-in",
          "SHA256SUMS",
          "-sigfile",
          "signature",
        ],
        { cwd: folder, encoding: "utf8" },
      );

      expect(output).toContain("Signature Verified Successfully");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
