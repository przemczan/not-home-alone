import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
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

/** This repository's migration journal, which a release built from it carries. */
export const repositoryJournal = readFileSync(
  fileURLToPath(new URL("../../drizzle/meta/_journal.json", import.meta.url)),
  "utf8",
);

/** A journal listing `tags`, in drizzle-kit's form. */
export function journalOf(tags: readonly string[]): string {
  return JSON.stringify({ entries: tags.map((tag, idx) => ({ idx, tag })) });
}

/**
 * A release tarball holding only `server/drizzle/meta/_journal.json` under its top folder, as one
 * ustar entry: what the app reads of a download before it starts the helper.
 */
export function releaseTarball(
  version: string,
  architecture: string,
  journal: string = repositoryJournal,
): Buffer {
  const topFolder = releaseFileNames(version, architecture).tarball.replace(/\.tar\.gz$/, "");
  const contents = Buffer.from(journal);
  const header = Buffer.alloc(BLOCK);
  const octal = (offset: number, length: number, value: number): void => {
    header.write(`${value.toString(8).padStart(length - 1, "0")}\0`, offset, "latin1");
  };
  header.write(`${topFolder}/server/drizzle/meta/_journal.json`, 0, "utf8");
  octal(100, 8, 0o644);
  octal(108, 8, 0);
  octal(116, 8, 0);
  octal(124, 12, contents.length);
  octal(136, 12, 1_700_000_000);
  header.write("0", 156, "latin1");
  header.write("ustar\u000000", 257, "latin1");
  header.fill(0x20, 148, 156);
  const checksum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, "latin1");
  const padding = Buffer.alloc((BLOCK - (contents.length % BLOCK)) % BLOCK);
  return gzipSync(Buffer.concat([header, contents, padding, Buffer.alloc(BLOCK * 2)]));
}

const BLOCK = 512;

/**
 * A release's SHA256SUMS listing `tarball`, signed by `key`, and the tarball itself: by default
 * one carrying this repository's journal, so the migration guard lets it through.
 */
export function signedRelease(
  version: string,
  architecture: string,
  key: TestSigningKey,
  tarball: Buffer = releaseTarball(version, architecture),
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
