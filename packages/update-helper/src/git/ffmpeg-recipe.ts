// The hash of how a checkout builds ffmpeg (docs/installation/decisions/0023-bundled-ffmpeg.md):
// the files of scripts/release/ffmpeg/ but its tests, and the ffmpeg, zlib and build container pins
// of scripts/release/pins.json. A release carries it as FFMPEG_RECIPE; a git-mode build, which
// reuses the installed ffmpeg, compares its branch's with it and warns when they differ.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const RECIPE_FOLDER = "scripts/release/ffmpeg";
const PINS_FILE = "scripts/release/pins.json";
const RECIPE_PINS = ["ffmpeg", "zlib", "ffmpegBuildContainer"] as const;

/** The recipe's files, relative to the checkout, in a stable order. */
async function recipeFiles(checkout: string): Promise<string[]> {
  const entries = await readdir(join(checkout, RECIPE_FOLDER), {
    withFileTypes: true,
    recursive: true,
  });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith(".test.ts"))
    .map((entry) => join(entry.parentPath, entry.name).slice(checkout.length).replace(/^\/+/, ""))
    .toSorted();
}

/** The sha256, in hex, of the checkout's ffmpeg recipe and pins. */
export async function ffmpegRecipeHash(checkout: string): Promise<string> {
  const hash = createHash("sha256");
  for (const file of await recipeFiles(checkout)) {
    const content = await readFile(join(checkout, file));
    hash.update(`${file}\0${String(content.length)}\0`);
    hash.update(content);
  }
  const pins: unknown = JSON.parse(await readFile(join(checkout, PINS_FILE), "utf8"));
  const pinsOf = (name: string): unknown =>
    typeof pins === "object" && pins !== null
      ? Object.getOwnPropertyDescriptor(pins, name)?.value
      : undefined;
  hash.update(JSON.stringify(RECIPE_PINS.map((name) => [name, pinsOf(name) ?? null])));
  return hash.digest("hex");
}
