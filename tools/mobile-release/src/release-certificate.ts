// The app's release certificate, pinned by its SHA-256 in the repository, so a release signed by
// any other key is refused before it is published (docs/mobile-app/releasing.md).
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The committed fingerprint, from the repository's root. */
export const RELEASE_CERTIFICATE_PATH = "apps/mobile/signing/release-certificate.txt";

/** What the file holds before the release key exists. */
export const PLACEHOLDER_FINGERPRINT = "0".repeat(64);

export class ReleaseCertificateError extends Error {
  override readonly name = "ReleaseCertificateError";
}

const FINGERPRINT = /^[0-9a-f]{64}$/;

export function isPlaceholder(fingerprint: string): boolean {
  return fingerprint === PLACEHOLDER_FINGERPRINT;
}

/** The committed SHA-256, as 64 lowercase hex digits; the placeholder too. */
export async function readReleaseCertificate(root: string): Promise<string> {
  const text = await readFile(join(root, RELEASE_CERTIFICATE_PATH), "utf8");
  const fingerprint = text.replace(/\n$/, "");
  if (!FINGERPRINT.test(fingerprint)) {
    throw new ReleaseCertificateError(
      `${RELEASE_CERTIFICATE_PATH} should hold the certificate's SHA-256 as 64 lowercase hex digits on one line`,
    );
  }
  return fingerprint;
}

// apksigner names a signer "Signer #1", by the SDK range it covers ("Signer (minSdkVersion=24, ...)"),
// or by its scheme only ("V3.0 Signer:"), depending on its version and the APK's signature schemes.
const SIGNER_LINE =
  /^(?:V\d+(?:\.\d+)? )?Signer[^\n]*? certificate SHA-256 digest: ([0-9a-fA-F]{64})\s*$/gm;

/** Each distinct signing certificate's SHA-256 in `apksigner verify --print-certs` output, lowercased. */
export function certificatesInApksignerOutput(text: string): string[] {
  return [
    ...new Set([...text.matchAll(SIGNER_LINE)].map((match) => (match[1] ?? "").toLowerCase())),
  ];
}
