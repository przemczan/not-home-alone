// Builds, pushes and tags the container image from the release tarballs
// (docs/installation/decisions/0018-container-image-on-ghcr.md, 0019-image-digest-signed.md).
// Needs Docker with buildx; uses Node's own modules only.
//
//   node scripts/release/container.ts build --release dist/release [--version X.Y.Z]
//     (--load <tag> | --push --repository owner/name) [--revision <commit>]
//       --load builds this machine's platform into Docker. --push builds linux/amd64 and
//       linux/arm64, pushes them to ghcr.io/<owner>/nothomealone by digest alone, and writes
//       image-digest.txt and compose.yaml into the release folder.
//   node scripts/release/container.ts finish --release dist/release
//       Writes SHA256SUMS again, now listing image-digest.txt and compose.yaml.
//   node scripts/release/container.ts tag --digest-file dist/release/image-digest.txt [--version X.Y.Z]
//       Tags the signed digest X.Y.Z, X.Y, X and latest, and checks every tag resolves to it.
import { execFileSync } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { architectures } from "./architecture.ts";
import { RELEASE_VERSION } from "./arguments.ts";
import { writeSums } from "./checksums.ts";
import { manifestVersion } from "./json.ts";
import { SIGNATURES_FILE } from "./signing.ts";
import { releaseName } from "./stage.ts";

const checkout = fileURLToPath(new URL("../../", import.meta.url));
/** The image's build context, holding its Dockerfile, entrypoint and the Compose template. */
export const containerFolder = join(checkout, "deploy", "container");
export const composeTemplate = join(containerFolder, "compose.yaml");

/** The release assets this script adds, which SHA256SUMS lists like every other file. */
export const DIGEST_FILE = "image-digest.txt";
export const COMPOSE_ASSET = "compose.yaml";

export const IMAGE_NAME = "nothomealone";
export const IMAGE_PLATFORMS = ["linux/amd64", "linux/arm64"] as const;
const IMAGE_PLACEHOLDER = "@IMAGE@";

const USAGE = `Usage: node scripts/release/container.ts build --release <folder> [--version X.Y.Z] (--load <tag> | --push --repository owner/name) [--revision <commit>]
       node scripts/release/container.ts finish --release <folder>
       node scripts/release/container.ts tag --digest-file <file> [--version X.Y.Z]`;

export class ContainerError extends Error {
  override readonly name = "ContainerError";
}

interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: string | undefined;
}

function parseVersion(version: string): Version {
  const match = RELEASE_VERSION.exec(version);
  if (match?.[1] === undefined || match[2] === undefined || match[3] === undefined) {
    throw new ContainerError(`"${version}" is not a version such as 1.2.3`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
  };
}

/** A GitHub account's name, lower-cased, as an image path must be. */
const OWNER = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;

/** `ghcr.io/<owner>/nothomealone`, with the owner lower-cased; refuses a name GitHub wouldn't give. */
export function imageRepository(owner: string): string {
  const lowered = owner.toLowerCase();
  if (!OWNER.test(lowered)) throw new ContainerError(`"${owner}" is not a GitHub account's name`);
  return `ghcr.io/${lowered}/${IMAGE_NAME}`;
}

/** The repository's owner, from `owner/name` as `GITHUB_REPOSITORY` gives it. */
export function repositoryOwner(repository: string): string {
  const [owner, name, ...rest] = repository.split("/");
  if (owner === undefined || owner === "" || name === undefined || name === "" || rest.length > 0) {
    throw new ContainerError(`"${repository}" is not a repository such as owner/name`);
  }
  return owner;
}

/**
 * The tags a release's image gets: `X.Y.Z`, `X.Y`, `X` and `latest`. A prerelease gets its own
 * tag only, so no pull of a moving tag brings it.
 */
export function imageTags(version: string): string[] {
  const { major, minor, patch, prerelease } = parseVersion(version);
  if (prerelease !== undefined) return [version];
  return [`${major}.${minor}.${patch}`, `${major}.${minor}`, `${major}`, "latest"];
}

/**
 * The tag the release's Compose file follows: the major, `X`, so a pull never brings the next
 * major (0018). While the major is 0 every minor may break, so it is `0.Y`; a prerelease follows
 * its own tag, the only one it has.
 */
export function composeTag(version: string): string {
  const { major, minor, prerelease } = parseVersion(version);
  if (prerelease !== undefined) return version;
  return major === 0 ? `0.${minor}` : `${major}`;
}

/**
 * A repository such as `ghcr.io/owner/nothomealone`: a registry host, then lower-case path parts;
 * or a local name alone, such as the smoke test's `nothomealone`.
 */
const REPOSITORY =
  /^[a-z0-9]+(?:[.-][a-z0-9]+)*(?::\d+)?(?:\/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*)*$/;
const TAG = /^[\w][\w.-]{0,127}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

/** An image reference by tag or by digest, such as `ghcr.io/owner/nothomealone:1`. */
function isImageReference(image: string): boolean {
  const byDigest = image.split("@");
  if (byDigest.length === 2) {
    return REPOSITORY.test(byDigest[0] ?? "") && DIGEST.test(byDigest[1] ?? "");
  }
  const colon = image.lastIndexOf(":");
  if (colon <= image.lastIndexOf("/")) return false;
  return REPOSITORY.test(image.slice(0, colon)) && TAG.test(image.slice(colon + 1));
}

/** The Compose template with its one `@IMAGE@` replaced by the image reference. */
export function renderCompose(template: string, image: string): string {
  const placeholders = template.split(IMAGE_PLACEHOLDER).length - 1;
  if (placeholders !== 1) {
    throw new ContainerError(
      `The Compose template must hold ${IMAGE_PLACEHOLDER} once, not ${String(placeholders)} times`,
    );
  }
  if (!isImageReference(image)) throw new ContainerError(`"${image}" is not an image reference`);
  return template.replace(IMAGE_PLACEHOLDER, image);
}

export interface ImageDigest {
  readonly repository: string;
  readonly digest: string;
  /** `<repository>@sha256:<hex>`, what Docker pulls. */
  readonly reference: string;
}

/** A parsed JSON object's field; undefined when it isn't an object. */
function fieldOf(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  const found: unknown = Reflect.get(value, key);
  return found;
}

/** `image-digest.txt`'s line for the index buildx pushed, read from its `--metadata-file`. */
export function imageDigestLine(metadataJson: string, repository: string): string {
  if (!REPOSITORY.test(repository)) {
    throw new ContainerError(`"${repository}" is not an image repository`);
  }
  let metadata: unknown;
  try {
    metadata = JSON.parse(metadataJson);
  } catch {
    throw new ContainerError("buildx's metadata file is not JSON");
  }
  const digest = fieldOf(metadata, "containerimage.digest");
  if (typeof digest !== "string" || !DIGEST.test(digest)) {
    throw new ContainerError("buildx's metadata file holds no containerimage.digest");
  }
  return `${repository}@${digest}\n`;
}

/** Reads `image-digest.txt` strictly: exactly `<repository>@sha256:<64 hex>` and a newline. */
export function parseImageDigest(text: string): ImageDigest {
  const match = /^([^@\s]+)@(sha256:[0-9a-f]{64})\n$/.exec(text);
  if (match?.[1] === undefined || match[2] === undefined || !REPOSITORY.test(match[1])) {
    throw new ContainerError(`${DIGEST_FILE} must hold one line, <repository>@sha256:<64 hex>`);
  }
  return { repository: match[1], digest: match[2], reference: `${match[1]}@${match[2]}` };
}

function docker(args: readonly string[]): void {
  execFileSync("docker", args, { cwd: checkout, stdio: "inherit" });
}

function dockerOutput(args: readonly string[]): string {
  return execFileSync("docker", args, {
    cwd: checkout,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
}

async function requireTarballs(release: string, version: string): Promise<void> {
  const missing: string[] = [];
  for (const architecture of architectures) {
    const tarball = `${releaseName(version, architecture)}.tar.gz`;
    try {
      await access(join(release, tarball));
    } catch {
      missing.push(tarball);
    }
  }
  if (missing.length > 0) {
    throw new ContainerError(
      `${release} lacks ${missing.join(", ")}: run pnpm release:build first`,
    );
  }
}

export type BuildOutput =
  | { readonly kind: "load"; readonly tag: string }
  | { readonly kind: "push"; readonly repository: string; readonly source: string };

/** `docker buildx build`'s arguments for the image of the release folder's tarballs. */
export function buildArguments(options: {
  readonly release: string;
  readonly version: string;
  readonly revision: string;
  readonly output: BuildOutput;
  readonly metadataFile: string;
}): string[] {
  const common = [
    "buildx",
    "build",
    containerFolder,
    "--build-context",
    `release=${options.release}`,
    "--build-arg",
    `VERSION=${options.version}`,
    "--build-arg",
    `REVISION=${options.revision}`,
    // The provenance is GitHub's attestation instead, and the index stays the two images alone.
    "--provenance=false",
    "--sbom=false",
    "--metadata-file",
    options.metadataFile,
  ];
  if (options.output.kind === "load") {
    return [...common, "--load", "--tag", options.output.tag];
  }
  const { repository, source } = options.output;
  // No tag yet: publish tags the signed digest once the maintainer approved the signing.
  const output = [
    "type=image",
    `name=${repository}`,
    "push-by-digest=true",
    "name-canonical=true",
    "push=true",
    `annotation-index.org.opencontainers.image.source=${source}`,
    "annotation-index.org.opencontainers.image.licenses=AGPL-3.0-only",
  ].join(",");
  return [
    ...common,
    "--build-arg",
    `SOURCE=${source}`,
    "--platform",
    IMAGE_PLATFORMS.join(","),
    "--output",
    output,
  ];
}

async function build(options: {
  readonly release: string;
  readonly version: string;
  readonly revision: string;
  readonly output: BuildOutput;
}): Promise<void> {
  await requireTarballs(options.release, options.version);
  // Outside the release folder, where every file would be listed in SHA256SUMS.
  const work = await mkdtemp(join(tmpdir(), "nothomealone-image-"));
  try {
    const metadataFile = join(work, "metadata.json");
    docker(buildArguments({ ...options, metadataFile }));
    if (options.output.kind === "load") return;
    const line = imageDigestLine(await readFile(metadataFile, "utf8"), options.output.repository);
    await writeFile(join(options.release, DIGEST_FILE), line, { mode: 0o644 });
    const compose = renderCompose(
      await readFile(composeTemplate, "utf8"),
      `${options.output.repository}:${composeTag(options.version)}`,
    );
    await writeFile(join(options.release, COMPOSE_ASSET), compose, { mode: 0o644 });
    process.stdout.write(`Pushed ${line}Wrote ${DIGEST_FILE} and ${COMPOSE_ASSET}\n`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function finish(release: string): Promise<void> {
  for (const name of [DIGEST_FILE, COMPOSE_ASSET]) {
    try {
      await access(join(release, name));
    } catch {
      throw new ContainerError(`${release} lacks ${name}: run the build with --push first`);
    }
  }
  // A signature over an earlier SHA256SUMS would no longer match.
  await rm(join(release, SIGNATURES_FILE), { force: true });
  process.stdout.write(`Wrote ${join(release, "SHA256SUMS")}:\n${await writeSums(release)}`);
}

/** The digest a tag resolves to now, as the registry answers it. */
function resolvedDigest(image: string): string {
  const manifest: unknown = JSON.parse(
    dockerOutput(["buildx", "imagetools", "inspect", image, "--format", "{{json .Manifest}}"]),
  );
  const digest = fieldOf(manifest, "digest");
  if (typeof digest !== "string") throw new ContainerError(`${image} has no digest`);
  return digest;
}

/** Tags the signed digest, an exact copy, and fails unless every tag resolves to it. */
async function tag(digestFile: string, version: string): Promise<void> {
  const signed = parseImageDigest(await readFile(digestFile, "utf8"));
  const tags = imageTags(version).map((name) => `${signed.repository}:${name}`);
  docker([
    "buildx",
    "imagetools",
    "create",
    ...tags.flatMap((name) => ["--tag", name]),
    signed.reference,
  ]);
  for (const name of tags) {
    const found = resolvedDigest(name);
    if (found !== signed.digest) {
      throw new ContainerError(`${name} resolves to ${found}, not the signed ${signed.digest}`);
    }
    process.stdout.write(`${name} resolves to ${signed.digest}\n`);
  }
}

async function defaultVersion(): Promise<string> {
  return manifestVersion(join(checkout, "package.json"), "package.json");
}

class UsageError extends Error {
  override readonly name = "UsageError";
}

function readOptions(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args],
      options: {
        release: { type: "string" },
        version: { type: "string" },
        load: { type: "string" },
        push: { type: "boolean", default: false },
        repository: { type: "string" },
        revision: { type: "string" },
        "digest-file": { type: "string" },
      },
      allowPositionals: false,
      strict: true,
    }).values;
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

function required(value: string | undefined, name: string): string {
  if (value === undefined || value === "") throw new UsageError(`--${name} is required`);
  return value;
}

function buildOutput(values: ReturnType<typeof readOptions>): BuildOutput {
  if (values.push === (values.load !== undefined)) {
    throw new UsageError("Give either --load <tag> or --push");
  }
  if (values.load !== undefined) return { kind: "load", tag: required(values.load, "load") };
  const repository = required(values.repository, "repository");
  return {
    kind: "push",
    repository: imageRepository(repositoryOwner(repository)),
    source: `https://github.com/${repository}`,
  };
}

async function main(args: readonly string[]): Promise<void> {
  const [command, ...rest] = args;
  const values = readOptions(rest);
  switch (command) {
    case "build":
      return build({
        release: resolve(checkout, required(values.release, "release")),
        version: values.version ?? (await defaultVersion()),
        revision: values.revision ?? "unknown",
        output: buildOutput(values),
      });
    case "finish":
      return finish(resolve(checkout, required(values.release, "release")));
    case "tag":
      return tag(
        resolve(checkout, required(values["digest-file"], "digest-file")),
        values.version ?? (await defaultVersion()),
      );
    default:
      throw new UsageError(command === undefined ? "Give a command" : `Unknown command ${command}`);
  }
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof UsageError) {
      process.stderr.write(`${message}\n${USAGE}\n`);
      process.exitCode = 2;
    } else {
      process.stderr.write(`${message}\n`);
      process.exitCode = 1;
    }
  }
}
