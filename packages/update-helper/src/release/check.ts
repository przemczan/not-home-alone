import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { finished } from "node:stream/promises";
import type { PinnedKey } from "./pinned-keys.ts";
import { ReleaseRefusal } from "./refusal.ts";
import { parseSums, SumsError } from "./sums.ts";
import { SignatureError, verifySums } from "./signatures.ts";

export interface SignedReleaseFiles {
  readonly sums: Uint8Array;
  readonly signatures: Uint8Array;
  readonly tarballName: string;
  /** The tarball's SHA-256, lower-case hex, as sha256OfFile gives it. */
  readonly tarballSha256: string;
}

/**
 * The signing rule, applied by verify and, earlier, by the app after a download: SHA256SUMS
 * signed by the pinned keys, and listing the tarball with its hash.
 */
export function checkSignedRelease(files: SignedReleaseFiles, keys: readonly PinnedKey[]): void {
  if (keys.length === 0) throw new ReleaseRefusal("no-pinned-keys", "No release key is pinned");
  try {
    verifySums(files.sums, Buffer.from(files.signatures).toString("utf8"), keys);
  } catch (error) {
    if (error instanceof SignatureError) throw new ReleaseRefusal("bad-signature", error.message);
    throw error;
  }
  let listed;
  try {
    listed = parseSums(Buffer.from(files.sums).toString("utf8")).find(
      (sum) => sum.name === files.tarballName,
    );
  } catch (error) {
    if (error instanceof SumsError) throw new ReleaseRefusal("checksum-mismatch", error.message);
    throw error;
  }
  if (listed === undefined) {
    throw new ReleaseRefusal("checksum-mismatch", `SHA256SUMS doesn't list ${files.tarballName}`);
  }
  if (listed.sha256 !== files.tarballSha256) {
    throw new ReleaseRefusal("checksum-mismatch", `${files.tarballName} doesn't match SHA256SUMS`);
  }
}

/** The file's SHA-256, read as a stream, as a tarball is too big to read whole. */
export async function sha256OfFile(file: string): Promise<string> {
  const hash = createHash("sha256");
  const stream = createReadStream(file);
  stream.on("data", (chunk) => hash.update(chunk));
  await finished(stream);
  return hash.digest("hex");
}
