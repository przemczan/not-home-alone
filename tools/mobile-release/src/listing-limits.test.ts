import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..", "..");
const metadata = join(root, "apps", "mobile", "fastlane", "metadata", "android");
const gradleFile = join(root, "apps", "mobile", "androidApp", "build.gradle.kts");

const languages = readdirSync(metadata).filter((name) =>
  statSync(join(metadata, name)).isDirectory(),
);

/** Characters as Play counts them: Unicode code points, without the final newline. */
function length(text: string): number {
  return Array.from(text.replace(/\r?\n$/, "")).length;
}

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function png(path: string) {
  const bytes = readFileSync(path);
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colourType: bytes[25],
  };
}

function versionCode(): number {
  const match = /versionCode = (\d+)/.exec(read(gradleFile));
  if (!match) throw new Error("versionCode not found in build.gradle.kts");
  return Number(match[1]);
}

describe("store listing text", () => {
  it("has the languages the app ships", () => {
    expect(languages).toContain("en-US");
    expect(languages).toContain("pl-PL");
  });

  describe.each(languages)("%s", (language) => {
    const dir = join(metadata, language);
    const limits: [string, number][] = [
      ["title.txt", 30],
      ["short_description.txt", 80],
      ["full_description.txt", 4000],
    ];

    for (const [file, max] of limits) {
      it(`${file} is not empty and at most ${max} characters`, () => {
        const text = read(join(dir, file));
        expect(text.trim()).not.toBe("");
        expect(length(text)).toBeLessThanOrEqual(max);
      });
    }

    it("changelogs are named by a positive integer and at most 500 characters", () => {
      const files = readdirSync(join(dir, "changelogs"));
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) {
        expect(file).toMatch(/^[1-9]\d*\.txt$/);
        const text = read(join(dir, "changelogs", file));
        expect(text.trim()).not.toBe("");
        expect(length(text)).toBeLessThanOrEqual(500);
      }
    });

    it("has a changelog for the current versionCode", () => {
      const text = read(join(dir, "changelogs", `${versionCode()}.txt`));
      expect(text.trim()).not.toBe("");
    });
  });
});

describe("store listing images (en-US)", () => {
  const images = join(metadata, "en-US", "images");

  it("icon is 512x512", () => {
    const { width, height } = png(join(images, "icon.png"));
    expect([width, height]).toEqual([512, 512]);
  });

  it("feature graphic is 1024x500 without alpha", () => {
    const { width, height, colourType } = png(join(images, "featureGraphic.png"));
    expect([width, height]).toEqual([1024, 500]);
    expect(colourType).toBe(2);
  });

  it("has 2 to 8 phone screenshots within Play's size rules", () => {
    const dir = join(images, "phoneScreenshots");
    const files = readdirSync(dir).filter((name) => name.endsWith(".png"));
    expect(files.length).toBeGreaterThanOrEqual(2);
    expect(files.length).toBeLessThanOrEqual(8);
    for (const file of files) {
      const { width, height } = png(join(dir, file));
      const short = Math.min(width, height);
      const long = Math.max(width, height);
      expect(short, file).toBeGreaterThanOrEqual(320);
      expect(long, file).toBeLessThanOrEqual(3840);
      expect(long, file).toBeLessThanOrEqual(2 * short);
    }
  });
});
