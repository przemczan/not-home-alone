import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { releaseFileNames } from "@nothomealone/update-helper";

/** A release signing key made for a test, as the release workflow's would sign. */
export interface TestSigningKey {
  readonly id: string;
  readonly privateKey: KeyObject;
  readonly publicPem: string;
}

export function makeSigningKey(): TestSigningKey {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const { x } = publicKey.export({ format: "jwk" });
  if (x === undefined) throw new Error("The ed25519 key has no public part");
  const id = createHash("sha256").update(Buffer.from(x, "base64url")).digest("hex").slice(0, 16);
  const publicPem = publicKey.export({ format: "pem", type: "spki" }).toString();
  return { id, privateKey, publicPem };
}

/** Writes a release-signing-keys/ folder that pins `keys`, as a release carries it. */
export async function writePinnedKeys(
  folder: string,
  keys: readonly TestSigningKey[],
): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, "keys.json"),
    JSON.stringify({
      keys: keys.map((key) => ({ id: key.id, file: `${key.id}.pem`, role: "active" })),
    }),
  );
  await Promise.all(
    keys.map(async (key) => writeFile(join(folder, `${key.id}.pem`), key.publicPem)),
  );
}

/** A release's three downloads, by their names on the release page. */
export type ReleaseFiles = ReadonlyMap<string, Buffer>;

/** A release's SHA256SUMS listing `tarball`, signed by `key`, and the tarball itself. */
export function signedRelease(
  version: string,
  architecture: string,
  key: TestSigningKey,
  tarball: Buffer = Buffer.from(`the ${version} release`),
): ReleaseFiles {
  const names = releaseFileNames(version, architecture);
  const sha256 = createHash("sha256").update(tarball).digest("hex");
  const sums = Buffer.from(`${sha256}  ${names.tarball}\n`);
  const signature = sign(null, sums, key.privateKey).toString("base64");
  return new Map([
    [names.sums, sums],
    [names.signatures, Buffer.from(`ed25519 ${key.id} ${signature}\n`)],
    [names.tarball, tarball],
  ]);
}
