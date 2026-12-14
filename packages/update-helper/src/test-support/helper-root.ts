// A server's update paths in a temporary folder for the helper's tests: an installed release with
// its pinned key, the app's request and a signed release download, each as the app leaves them.
import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { helperPaths, releaseFileNames, type HelperPaths } from "../paths.ts";
import { formatRequest, PROTOCOL_FORMAT } from "../protocol.ts";
import { newTestKey, signatureLines, writePinnedKeys, type TestKey } from "./keys.ts";
import { tarGz, type TarEntry } from "./tar.ts";

export const RUNNING_VERSION = "1.2.3";
export const NEW_VERSION = "1.3.0";

export interface HelperRoot {
  readonly root: string;
  readonly paths: HelperPaths;
  /** The key the installed release pins. */
  readonly key: TestKey;
  readonly requestId: string;
}

/** A root with release RUNNING_VERSION installed as `current`, pinning one key. */
export async function makeHelperRoot(architecture = "x64"): Promise<HelperRoot> {
  const root = await mkdtemp(join(tmpdir(), "update-helper-"));
  const paths = helperPaths(root);
  const key = newTestKey();
  const installed = join(paths.installFolder, RUNNING_VERSION);
  await mkdir(installed, { recursive: true });
  await writeFile(join(installed, "VERSION"), `${RUNNING_VERSION}\n`);
  await writeFile(join(installed, "ARCH"), `${architecture}\n`);
  await writePinnedKeys(join(installed, "release-signing-keys"), [key]);
  await symlink(RUNNING_VERSION, paths.currentRelease);
  await mkdir(paths.stateFolder, { recursive: true });
  return { root, paths, key, requestId: randomUUID() };
}

async function privateFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await chmod(folder, 0o700);
}

async function privateFile(file: string, content: string | Buffer): Promise<void> {
  await writeFile(file, content, { mode: 0o600 });
  await chmod(file, 0o600);
}

/** The app's request file, as the app writes it, or any text in its place. */
export async function writeRequest(
  helper: HelperRoot,
  text = formatRequest({
    format: PROTOCOL_FORMAT,
    requestId: helper.requestId,
    version: NEW_VERSION,
  }),
): Promise<void> {
  await privateFolder(helper.paths.requestFolder);
  await privateFile(join(helper.paths.requestFolder, helper.paths.requestFileName), text);
}

/** A release's tarball entries: VERSION, ARCH and its installer, under its one top folder. */
export function releaseEntries(
  version = NEW_VERSION,
  architecture = "x64",
  inside: { version?: string; architecture?: string; installer?: boolean } = {},
): TarEntry[] {
  const top = `nothomealone-${version}-linux-${architecture}`;
  return [
    { name: `${top}/`, type: "5" },
    { name: `${top}/VERSION`, content: `${inside.version ?? version}\n` },
    { name: `${top}/ARCH`, content: `${inside.architecture ?? architecture}\n` },
    ...(inside.installer === false
      ? []
      : [
          { name: `${top}/installer/`, type: "5" },
          { name: `${top}/installer/install.sh`, mode: 0o755, content: "#!/usr/bin/env bash\n" },
        ]),
  ];
}

export interface DownloadOptions {
  readonly version?: string;
  readonly architecture?: string;
  readonly entries?: readonly TarEntry[];
  /** The tarball's bytes in place of the entries packed. */
  readonly tarball?: Buffer;
  /** Who signs SHA256SUMS; the pinned key when left out. */
  readonly signers?: readonly TestKey[];
  /** The hash SHA256SUMS lists for the tarball; its own when left out. */
  readonly listedSha256?: string;
}

/** The three downloads, signed, in the app's downloads folder. */
export async function writeDownloads(
  helper: HelperRoot,
  options: DownloadOptions = {},
): Promise<ReturnType<typeof releaseFileNames>> {
  const version = options.version ?? NEW_VERSION;
  const names = releaseFileNames(version, options.architecture ?? "x64");
  const tarball =
    options.tarball ?? tarGz(options.entries ?? releaseEntries(version, options.architecture));
  const sha256 = options.listedSha256 ?? createHash("sha256").update(tarball).digest("hex");
  const sums = Buffer.from(`${sha256}  ${names.tarball}\n`);
  const folder = helper.paths.downloadsFolder;
  await privateFolder(folder);
  await privateFile(join(folder, names.tarball), tarball);
  await privateFile(join(folder, names.sums), sums);
  await privateFile(
    join(folder, names.signatures),
    signatureLines(sums, options.signers ?? [helper.key]),
  );
  return names;
}
