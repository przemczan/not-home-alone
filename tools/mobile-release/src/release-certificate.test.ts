import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { certificateProblem } from "./check-certificate.ts";
import {
  certificatesInApksignerOutput,
  isPlaceholder,
  PLACEHOLDER_FINGERPRINT,
  RELEASE_CERTIFICATE_PATH,
  ReleaseCertificateError,
  readReleaseCertificate,
} from "./release-certificate.ts";

const RELEASE = "3f2a".repeat(16);
const OTHER = "ab".repeat(32);

const apksignerOutput = (digests: readonly string[]): string =>
  digests
    .map(
      (digest, index) =>
        `Signer #${index + 1} certificate DN: CN=NotHomeAlone\n` +
        `Signer #${index + 1} certificate SHA-256 digest: ${digest}\n` +
        `Signer #${index + 1} certificate SHA-1 digest: ${"0".repeat(40)}\n`,
    )
    .join("");

describe("readReleaseCertificate", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "mobile-certificate-"));
    await mkdir(dirname(join(root, RELEASE_CERTIFICATE_PATH)), { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("reads the fingerprint on its line", async () => {
    await writeFile(join(root, RELEASE_CERTIFICATE_PATH), `${RELEASE}\n`);
    expect(await readReleaseCertificate(root)).toBe(RELEASE);
  });

  it.each([
    RELEASE.toUpperCase(),
    RELEASE.slice(1),
    `${RELEASE}\n${RELEASE}`,
    `3f:2a${RELEASE.slice(4)}`,
  ])("refuses %j", async (text) => {
    await writeFile(join(root, RELEASE_CERTIFICATE_PATH), `${text}\n`);
    await expect(readReleaseCertificate(root)).rejects.toThrow(ReleaseCertificateError);
  });

  it("reads the committed placeholder", async () => {
    const committed = await readReleaseCertificate(join(import.meta.dirname, "../../.."));
    expect(committed).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("isPlaceholder", () => {
  it("is true for 64 zeros only", () => {
    expect(isPlaceholder(PLACEHOLDER_FINGERPRINT)).toBe(true);
    expect(isPlaceholder(RELEASE)).toBe(false);
  });
});

describe("certificatesInApksignerOutput", () => {
  it("reads every signer's SHA-256, lowercased", () => {
    expect(certificatesInApksignerOutput(apksignerOutput([RELEASE, OTHER.toUpperCase()]))).toEqual([
      RELEASE,
      OTHER,
    ]);
  });

  it("is empty for output without signers", () => {
    expect(certificatesInApksignerOutput("DOES NOT VERIFY\n")).toEqual([]);
  });
});

describe("certificateProblem", () => {
  it("passes the release certificate alone", () => {
    expect(certificateProblem(RELEASE, [RELEASE])).toBeNull();
  });

  it("refuses while the committed fingerprint is the placeholder", () => {
    expect(certificateProblem(PLACEHOLDER_FINGERPRINT, [RELEASE])).toMatch(
      /set it first: docs\/mobile-app\/releasing\.md/,
    );
  });

  it("refuses no signer or more than one", () => {
    expect(certificateProblem(RELEASE, [])).toMatch(/exactly one signer/);
    expect(certificateProblem(RELEASE, [RELEASE, OTHER])).toMatch(/it has 2/);
  });

  it("refuses another certificate", () => {
    expect(certificateProblem(RELEASE, [OTHER])).toMatch(`signed by ${OTHER}`);
  });
});

describe("certificatesInApksignerOutput", () => {
  it("reads signers numbered by apksigner", () => {
    expect(certificatesInApksignerOutput(apksignerOutput([RELEASE, OTHER]))).toEqual([
      RELEASE,
      OTHER,
    ]);
  });

  it("reads signers named by the SDK range they cover, once for the same certificate", () => {
    const output =
      `Signer (minSdkVersion=24, maxSdkVersion=32) certificate SHA-256 digest: ${RELEASE.toUpperCase()}\n` +
      `Signer (minSdkVersion=33, maxSdkVersion=2147483647) certificate SHA-256 digest: ${RELEASE}\n`;
    expect(certificatesInApksignerOutput(output)).toEqual([RELEASE]);
  });

  it("reads signers named by their signature scheme only", () => {
    const output =
      `V3.0 Signer: certificate DN: CN=NotHomeAlone\n` +
      `V3.0 Signer: certificate SHA-256 digest: ${RELEASE}\n` +
      `V3.1 Signer: certificate SHA-256 digest: ${RELEASE}\n`;
    expect(certificatesInApksignerOutput(output)).toEqual([RELEASE]);
  });
});
