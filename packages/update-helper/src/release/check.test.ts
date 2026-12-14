import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { newTestKey, signatureLines, type TestKey } from "../test-support/keys.ts";
import { unpackRelease } from "./archive.ts";
import { checkSignedRelease, sha256OfFile, type SignedReleaseFiles } from "./check.ts";
import { loadPinnedKeys } from "./pinned-keys.ts";
import { ReleaseRefusal } from "./refusal.ts";
import { verifySums } from "./signatures.ts";

const TARBALL = "nothomealone-1.2.3-linux-x64.tar.gz";
const HASH = "c".repeat(64);
const active = newTestKey();
const stranger = newTestKey();

/** The committed release scripts/release/signing-fixture.test.ts checks too, signed by two keys. */
const fixture = fileURLToPath(new URL("fixtures/signed-release/", import.meta.url));

function release(sumsText: string, signers: readonly TestKey[]): SignedReleaseFiles {
  const sums = Buffer.from(sumsText);
  return {
    sums,
    signatures: Buffer.from(signatureLines(sums, signers)),
    tarballName: TARBALL,
    tarballSha256: HASH,
  };
}

function refusalOf(check: () => void): unknown {
  try {
    check();
  } catch (error) {
    return error;
  }
  return undefined;
}

function expectRefusal(check: () => void, reason: string): void {
  const error = refusalOf(check);
  expect(error).toBeInstanceOf(ReleaseRefusal);
  expect(error).toMatchObject({ reason });
}

describe("checkSignedRelease", () => {
  const goodSums = `${"d".repeat(64)}  SHA256SUMS.other\n${HASH}  ${TARBALL}\n`;

  it("accepts SHA256SUMS signed by a pinned key and listing the tarball's hash", () => {
    expect(() => checkSignedRelease(release(goodSums, [stranger, active]), [active])).not.toThrow();
  });

  it("refuses as no-pinned-keys with no key pinned", () => {
    expectRefusal(() => checkSignedRelease(release(goodSums, [active]), []), "no-pinned-keys");
  });

  it("refuses as bad-signature with no signature by a pinned key", () => {
    expectRefusal(
      () => checkSignedRelease(release(goodSums, [stranger]), [active]),
      "bad-signature",
    );
  });

  it("refuses as bad-signature when a pinned key's signature fails", () => {
    const files = release(goodSums, [active]);
    const changed = { ...files, sums: Buffer.from(goodSums.replace("d", "e")) };

    expectRefusal(() => checkSignedRelease(changed, [active]), "bad-signature");
  });

  it("refuses as bad-signature with a signatures file out of form", () => {
    const files = { ...release(goodSums, [active]), signatures: Buffer.from("not a signature\n") };

    expectRefusal(() => checkSignedRelease(files, [active]), "bad-signature");
  });

  it("refuses as checksum-mismatch with a signed SHA256SUMS line out of form", () => {
    expectRefusal(
      () => checkSignedRelease(release(`${HASH} ${TARBALL}\n`, [active]), [active]),
      "checksum-mismatch",
    );
  });

  it("refuses as checksum-mismatch when SHA256SUMS doesn't list the tarball", () => {
    expectRefusal(
      () => checkSignedRelease(release(`${HASH}  other.tar.gz\n`, [active]), [active]),
      "checksum-mismatch",
    );
  });

  it("refuses as checksum-mismatch when the tarball's hash differs", () => {
    const files = { ...release(goodSums, [active]), tarballSha256: "f".repeat(64) };

    expectRefusal(() => checkSignedRelease(files, [active]), "checksum-mismatch");
  });
});

describe("sha256OfFile", () => {
  it("hashes the file's bytes", async () => {
    const folder = await mkdtemp(join(tmpdir(), "nothomealone-hash-"));
    try {
      const file = join(folder, "file");
      await writeFile(file, "contents");

      expect(await sha256OfFile(file)).toBe(createHash("sha256").update("contents").digest("hex"));
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});

describe("the committed signed release", () => {
  it("is signed by its pinned key, beside a key it doesn't pin", async () => {
    const keys = await loadPinnedKeys(join(fixture, "release-signing-keys"));
    const sums = await readFile(join(fixture, "SHA256SUMS"));
    const signatures = await readFile(join(fixture, "SHA256SUMS.sig"), "utf8");

    const files = {
      sums,
      signatures: Buffer.from(signatures),
      tarballName: TARBALL,
      tarballSha256: await sha256OfFile(join(fixture, TARBALL)),
    };

    expect(keys).toHaveLength(1);
    expect(signatures.split("\n")).toHaveLength(3);
    expect(verifySums(sums, signatures, keys)).toEqual(keys.map((key) => key.id));
    expect(() => checkSignedRelease(files, keys)).not.toThrow();
  });

  it("holds a tarball that unpacks", async () => {
    const folder = await mkdtemp(join(tmpdir(), "nothomealone-fixture-"));
    try {
      await unpackRelease({
        tarball: join(fixture, TARBALL),
        destination: join(folder, "unpacked"),
        topFolder: "nothomealone-1.2.3-linux-x64",
      });

      expect(
        await readFile(join(folder, "unpacked/nothomealone-1.2.3-linux-x64/VERSION"), "utf8"),
      ).toBe("1.2.3\n");
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
