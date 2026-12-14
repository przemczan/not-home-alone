// The verify side of SHA256SUMS.sig, a copy of scripts/release/signing.ts's: one
// `ed25519 <key id> <signature>` line per key, 1 to 4 lines, each signature the standard base64 of
// the raw 64-byte ed25519 signature over SHA256SUMS's exact bytes
// (docs/installation/decisions/0013-release-signing.md).
import { verify } from "node:crypto";
import type { PinnedKey } from "./pinned-keys.ts";

export const SIGNATURES_FILE = "SHA256SUMS.sig";
export const MAX_SIGNATURES = 4;
const MAX_SIGNATURES_BYTES = 4096;
const SIGNATURE_BYTES = 64;

export interface Signature {
  readonly keyId: string;
  readonly signature: Buffer;
}

export class SignatureError extends Error {
  override readonly name = "SignatureError";
}

const SIGNATURE_LINE = /^ed25519 ([0-9a-f]{16}) ([A-Za-z0-9+/]+={0,2})$/;

function signatureAt(line: string, index: number): Signature {
  const match = SIGNATURE_LINE.exec(line);
  const signature = match?.[2] === undefined ? undefined : Buffer.from(match[2], "base64");
  if (
    match?.[1] === undefined ||
    signature?.length !== SIGNATURE_BYTES ||
    signature.toString("base64") !== match[2]
  ) {
    throw new SignatureError(
      `${SIGNATURES_FILE} line ${index + 1} is not "ed25519 <key id> <base64 of 64 bytes>"`,
    );
  }
  return { keyId: match[1], signature };
}

/** Reads SHA256SUMS.sig strictly: any line out of form refuses the whole file. */
export function parseSignatures(text: string): Signature[] {
  if (Buffer.byteLength(text) > MAX_SIGNATURES_BYTES) {
    throw new SignatureError(`${SIGNATURES_FILE} is over ${MAX_SIGNATURES_BYTES} bytes`);
  }
  if (text === "" || !text.endsWith("\n")) {
    throw new SignatureError(`${SIGNATURES_FILE} must hold lines, each ending in a newline`);
  }
  const signatures = text
    .slice(0, -1)
    .split("\n")
    .map((line, index) => signatureAt(line, index));
  if (signatures.length > MAX_SIGNATURES) {
    throw new SignatureError(
      `${SIGNATURES_FILE} holds ${signatures.length} lines, at most ${MAX_SIGNATURES}`,
    );
  }
  const ids = signatures.map((signature) => signature.keyId);
  if (new Set(ids).size !== ids.length) {
    throw new SignatureError(`${SIGNATURES_FILE} signs with a key twice`);
  }
  return signatures;
}

/**
 * The ids of the pinned keys whose signatures verify. Lines of keys that aren't pinned are
 * skipped; it fails unless at least one pinned key verifies and none fails.
 */
export function verifySums(
  sums: Uint8Array,
  signaturesText: string,
  pinnedKeys: readonly PinnedKey[],
): string[] {
  const trusted = parseSignatures(signaturesText).flatMap((signature) => {
    const key = pinnedKeys.find((pinned) => pinned.id === signature.keyId);
    return key === undefined ? [] : [{ key, signature }];
  });
  if (trusted.length === 0) {
    throw new SignatureError(`${SIGNATURES_FILE} holds no signature by a pinned key`);
  }
  const failed = trusted.filter(
    ({ key, signature }) => !verify(null, sums, key.publicKey, signature.signature),
  );
  if (failed.length > 0) {
    throw new SignatureError(
      `The signature by ${failed.map(({ key }) => key.id).join(", ")} doesn't verify`,
    );
  }
  return trusted.map(({ key }) => key.id);
}
