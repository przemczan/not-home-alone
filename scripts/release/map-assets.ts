// The family map's fonts and sprites, which ship with each release so the map loads nothing from
// outside the instance (docs/location/maps.md, docs/location/decisions/0005-maps-and-place-names.md).
// They come from the commit of protomaps/basemaps-assets that scripts/release/pins.json pins beside
// the `@protomaps/basemaps` the server builds the style with: only the font stacks that style names,
// every glyph range of each, and the sprite flavours the screens use, with their licences. The
// layout under `map-assets/` is the one the server serves at `/map-assets/`:
//
//   fonts/<font stack>/<first>-<last>.pbf   (256 ranges per stack)
//   sprites/v4/<flavour>.json|.png|@2x.json|@2x.png
//   LICENSES/
//
// The archive is downloaded once into .cache/release/ and kept between builds; build-tarball.ts puts
// the same folder in every architecture's tarball.
//
//   node scripts/release/map-assets.ts --dev            (into apps/server/.map-assets/)
//   node scripts/release/map-assets.ts --out <folder>   (into <folder>/map-assets/)
import { execFileSync } from "node:child_process";
import { chmod, copyFile, cp, lstat, mkdir, readlink, rm, symlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { downloadPinned } from "./download.ts";
import { readJson } from "./json.ts";
import { checkBasemapsVersion, loadPins, type Pins } from "./pins.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const cache = join(repository, ".cache", "release");
const USAGE = "Usage: node scripts/release/map-assets.ts --dev | --out <folder>";

/** The folder of the release, and of `--out`, that holds the map's assets. */
export const MAP_ASSETS_FOLDER = "map-assets";
/** Where `--dev` puts them, for a server run from the checkout. */
export const devMapAssetsFolder = join(repository, "apps", "server", ".map-assets");
const spritesLicence = fileURLToPath(new URL("./map-assets-sprites-LICENSE.txt", import.meta.url));

/**
 * The font stacks @protomaps/basemaps' style names: Regular, Medium and Italic for labels, and the
 * Devanagari stack its labels switch to for a name in that script, whatever the map's language.
 */
export const fontStacks = [
  "Noto Sans Regular",
  "Noto Sans Medium",
  "Noto Sans Italic",
  "Noto Sans Devanagari Regular v1",
] as const;

/** The sprite sheets' version, as the style names it, and the flavours the screens use. */
export const SPRITES_VERSION = "v4";
export const spriteFlavours = ["light", "dark"] as const;

/** Every glyph range of a font stack, as MapLibre asks for them: `0-255.pbf` to `65280-65535.pbf`. */
export function glyphRanges(): string[] {
  return Array.from({ length: 256 }, (_, index) => `${index * 256}-${index * 256 + 255}.pbf`);
}

/** A sprite flavour's four files: its sheet and index, at 1x and 2x. */
export function spriteFiles(flavour: string): string[] {
  return [`${flavour}.json`, `${flavour}.png`, `${flavour}@2x.json`, `${flavour}@2x.png`];
}

/** The licences, from the archive, by where they go under `map-assets/`. */
const archiveLicences = [
  { from: "fonts/OFL.txt", to: "LICENSES/fonts-OFL.txt" },
  // Its "License" section says which licence covers which folder.
  { from: "README.md", to: "LICENSES/basemaps-assets-README.md" },
] as const;

export class MapAssetsError extends Error {
  override readonly name = "MapAssetsError";
}

/**
 * A file of `map-assets/`, by its path there: a copy of a file of the archive, by its path from the
 * archive's top folder, or a symlink, as the archive's Devanagari stack links the ranges it shares
 * with Noto Sans Regular to Regular's files.
 */
export type MapAsset =
  | { readonly kind: "file"; readonly from: string; readonly to: string }
  | { readonly kind: "link"; readonly to: string; readonly target: string };

type Found = "file" | "link" | "other" | "missing";

async function kindOf(path: string): Promise<Found> {
  try {
    const found = await lstat(path);
    if (found.isFile()) return "file";
    return found.isSymbolicLink() ? "link" : "other";
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return "missing";
    throw error;
  }
}

/**
 * Whether a glyph range's link `target` is the same range of another chosen stack, which the
 * archive holds as a file; any other link is refused.
 */
async function linksToChosenRange(
  extracted: string,
  stack: string,
  range: string,
  target: string,
): Promise<boolean> {
  const other = fontStacks.find((candidate) => target === `../${candidate}/${range}`);
  if (other === undefined || other === stack) return false;
  return (await kindOf(join(extracted, "fonts", other, range))) === "file";
}

/**
 * What of the archive, unpacked into `extracted` without its top folder, goes into `map-assets/`.
 * Fails, naming each, when a file is missing or isn't a plain file or an allowed link.
 */
export async function selectMapAssets(extracted: string): Promise<MapAsset[]> {
  const assets: MapAsset[] = [];
  const problems: string[] = [];
  const take = async (from: string, to: string): Promise<void> => {
    const found = await kindOf(join(extracted, from));
    if (found === "file") assets.push({ kind: "file", from, to });
    else problems.push(`${from} is ${found === "missing" ? "missing" : "not a plain file"}`);
  };
  for (const stack of fontStacks) {
    for (const range of glyphRanges()) {
      const path = `fonts/${stack}/${range}`;
      if ((await kindOf(join(extracted, path))) !== "link") {
        await take(path, path);
        continue;
      }
      const target = await readlink(join(extracted, path));
      if (await linksToChosenRange(extracted, stack, range, target)) {
        assets.push({ kind: "link", to: path, target });
      } else {
        problems.push(`${path} links to ${target}, not to the same range of another stack's file`);
      }
    }
  }
  for (const flavour of spriteFlavours) {
    for (const file of spriteFiles(flavour)) {
      const path = `sprites/${SPRITES_VERSION}/${file}`;
      await take(path, path);
    }
  }
  for (const { from, to } of archiveLicences) await take(from, to);
  if (problems.length > 0) {
    throw new MapAssetsError(
      `The basemaps-assets archive lacks what the map needs:\n${problems.map((problem) => `  ${problem}`).join("\n")}`,
    );
  }
  return assets;
}

/**
 * Writes the chosen assets into `target`, which must not exist yet, files 0644, with the sprites'
 * licence beside the archive's.
 */
export async function writeMapAssets(
  extracted: string,
  assets: readonly MapAsset[],
  target: string,
): Promise<void> {
  await mkdir(target, { mode: 0o755 });
  const place = async (to: string): Promise<string> => {
    const path = join(target, to);
    await mkdir(dirname(path), { recursive: true, mode: 0o755 });
    return path;
  };
  for (const asset of assets) {
    const path = await place(asset.to);
    if (asset.kind === "link") {
      await symlink(asset.target, path);
      continue;
    }
    await copyFile(join(extracted, asset.from), path);
    await chmod(path, 0o644);
  }
  const licence = await place("LICENSES/sprites-MIT.txt");
  await copyFile(spritesLicence, licence);
  await chmod(licence, 0o644);
}

/**
 * Downloads the pinned archive into `cacheFolder`, unless it is there already, and builds the
 * map's assets from it in `<cacheFolder>/map-assets/<commit>/`, which it returns.
 */
export async function buildMapAssets(pins: Pins, cacheFolder: string = cache): Promise<string> {
  const { commit, archive, archiveSha256 } = pins.mapAssets;
  const tarball = join(cacheFolder, `basemaps-assets-${commit}.tar.gz`);
  await downloadPinned(archive, tarball, archiveSha256);
  const work = join(cacheFolder, "map-assets");
  const extracted = join(work, "extracted");
  const built = join(work, commit);
  await rm(extracted, { recursive: true, force: true });
  await rm(built, { recursive: true, force: true });
  await mkdir(extracted, { recursive: true });
  execFileSync(
    "tar",
    [
      "--extract",
      "--gzip",
      "--file",
      tarball,
      "--directory",
      extracted,
      "--strip-components=1",
      "--no-same-owner",
    ],
    { stdio: "inherit" },
  );
  await writeMapAssets(extracted, await selectMapAssets(extracted), built);
  await rm(extracted, { recursive: true, force: true });
  return built;
}

/** Copies built map assets to `target`, replacing what was there, symlinks as they are. */
export async function copyMapAssets(built: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  await cp(built, target, { recursive: true, verbatimSymlinks: true });
}

/** Puts built map assets in the release folder, as `<stage>/map-assets/`. */
export async function installMapAssets(built: string, stage: string): Promise<void> {
  await copyMapAssets(built, join(stage, MAP_ASSETS_FOLDER));
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: { dev: { type: "boolean", default: false }, out: { type: "string" } },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  if (values.dev === (values.out !== undefined)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const pins = await loadPins();
  checkBasemapsVersion(pins, await readJson(join(repository, "apps/server/package.json")));
  const target =
    values.out === undefined
      ? devMapAssetsFolder
      : join(resolve(repository, values.out), MAP_ASSETS_FOLDER);
  await copyMapAssets(await buildMapAssets(pins), target);
  process.stdout.write(`Wrote the map's fonts and sprites to ${target}\n`);
  if (values.dev) {
    // The server finds the release's own folder from its Node, which a checkout has none beside.
    process.stdout.write(`Start the server with MAP_ASSETS_DIR=${target} to serve them.\n`);
  }
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
