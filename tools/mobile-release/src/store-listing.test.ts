import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changelogOf, LISTING_FOLDER, readListing, releaseNotesOf } from "./store-listing.ts";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "store-listing-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function put(path: string, text = ""): Promise<void> {
  const file = join(root, path);
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, text);
}

async function language(name: string, title: string): Promise<void> {
  await put(`${name}/title.txt`, `${title}\n`);
  await put(`${name}/short_description.txt`, "Short\n");
  await put(`${name}/full_description.txt`, "Full\nlines\n");
}

describe("readListing", () => {
  it("reads the texts of every language, trimmed of the trailing newline", async () => {
    await language("en-US", "Home");
    await language("pl-PL", "Dom");
    const listing = await readListing(root);
    expect(listing.map((each) => each.language)).toEqual(["en-US", "pl-PL"]);
    expect(listing[0]?.texts).toEqual({
      title: "Home",
      shortDescription: "Short",
      fullDescription: "Full\nlines",
    });
    expect(listing[0]?.images).toEqual({});
  });

  it("lists the images, screenshots sorted by name", async () => {
    await language("en-US", "Home");
    await put("en-US/images/icon.png");
    await put("en-US/images/featureGraphic.jpg");
    await put("en-US/images/phoneScreenshots/2.png");
    await put("en-US/images/phoneScreenshots/1.png");
    await put("en-US/images/phoneScreenshots/notes.txt");
    const [english] = await readListing(root);
    const at = (path: string) => join(root, "en-US", "images", path);
    expect(english?.images).toEqual({
      icon: [at("icon.png")],
      featureGraphic: [at("featureGraphic.jpg")],
      phoneScreenshots: [at("phoneScreenshots/1.png"), at("phoneScreenshots/2.png")],
    });
  });

  it("fails on a language without a text", async () => {
    await put("en-US/title.txt", "Home\n");
    await expect(readListing(root)).rejects.toThrow(/short_description\.txt is missing/);
  });
});

describe("changelogs", () => {
  it("reads the changelog of a version code, undefined when missing", async () => {
    await language("en-US", "Home");
    await put("en-US/changelogs/10203.txt", "Fixes\n");
    expect(await changelogOf(root, "en-US", 10203)).toBe("Fixes");
    expect(await changelogOf(root, "en-US", 10204)).toBeUndefined();
  });

  it("gathers the notes of the languages that have them", async () => {
    await language("en-US", "Home");
    await language("pl-PL", "Dom");
    await put("pl-PL/changelogs/10203.txt", "Poprawki\n");
    expect(await releaseNotesOf(root, 10203)).toEqual([{ language: "pl-PL", text: "Poprawki" }]);
  });
});

it("keeps the listing in the mobile app's fastlane folder", () => {
  expect(LISTING_FOLDER).toBe("apps/mobile/fastlane/metadata/android");
});
