// The Play store listing kept in the repository as a fastlane tree: one folder per language with its
// texts, images and the changelog of each version code.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ListingTexts, ImageType } from "./google-play-api.ts";
import type { ReleaseNote } from "./track-releases.ts";

export const LISTING_FOLDER = "apps/mobile/fastlane/metadata/android";

export interface Listing {
  readonly language: string;
  readonly texts: ListingTexts;
  /** Only the image types the language has; Play keeps the default language's for the others. */
  readonly images: Readonly<Partial<Record<ImageType, readonly string[]>>>;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readOptional(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

async function listOptional(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function readText(folder: string, name: string): Promise<string> {
  const text = await readOptional(join(folder, name));
  if (text === undefined) throw new Error(`${join(folder, name)} is missing`);
  return text.replace(/\r?\n$/, "");
}

/** The first of [names] that exists in [folder], as a one-file list, else none. */
async function firstExisting(folder: string, names: readonly string[]): Promise<string[]> {
  const present = new Set(await listOptional(folder));
  const found = names.find((name) => present.has(name));
  return found === undefined ? [] : [join(folder, found)];
}

async function screenshotsOf(folder: string): Promise<string[]> {
  const names = await listOptional(folder);
  return names
    .filter((name) => name.endsWith(".png"))
    .toSorted()
    .map((name) => join(folder, name));
}

async function readLanguage(root: string, language: string): Promise<Listing> {
  const folder = join(root, language);
  const images = join(folder, "images");
  const found: Partial<Record<ImageType, readonly string[]>> = {
    icon: await firstExisting(images, ["icon.png"]),
    featureGraphic: await firstExisting(images, ["featureGraphic.png", "featureGraphic.jpg"]),
    phoneScreenshots: await screenshotsOf(join(images, "phoneScreenshots")),
  };
  const present = Object.entries(found).filter(([, files]) => files.length > 0);
  return {
    language,
    texts: {
      title: await readText(folder, "title.txt"),
      shortDescription: await readText(folder, "short_description.txt"),
      fullDescription: await readText(folder, "full_description.txt"),
    },
    images: Object.fromEntries(present),
  };
}

async function languagesOf(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted();
}

/** Every language of the listing at [root], with its texts and the image files it has. */
export async function readListing(root: string): Promise<Listing[]> {
  const listings: Listing[] = [];
  for (const language of await languagesOf(root)) listings.push(await readLanguage(root, language));
  return listings;
}

/** The release notes of a version code in one language, or undefined when it has none. */
export async function changelogOf(
  root: string,
  language: string,
  versionCode: number,
): Promise<string | undefined> {
  const text = await readOptional(join(root, language, "changelogs", `${versionCode}.txt`));
  return text?.replace(/\r?\n$/, "");
}

/** The release notes of a version code in every language that has them. */
export async function releaseNotesOf(root: string, versionCode: number): Promise<ReleaseNote[]> {
  const notes: ReleaseNote[] = [];
  for (const language of await languagesOf(root)) {
    const text = await changelogOf(root, language, versionCode);
    if (text !== undefined && text !== "") notes.push({ language, text });
  }
  return notes;
}
