import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  fontStacks,
  glyphRanges,
  installMapAssets,
  MapAssetsError,
  selectMapAssets,
  writeMapAssets,
} from "./map-assets.ts";
import { requiredEntries } from "./stage.ts";

const DEVANAGARI = "Noto Sans Devanagari Regular v1";
/** The ranges the archive's Devanagari stack holds as its own files; it links the others to Regular's. */
const devanagariOwn = ["62720-62975.pbf", "62976-63231.pbf"];

/** Every path under `folder`, files and symlinks, from it. */
async function written(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .toSorted();
}

describe("glyphRanges", () => {
  it("names every range MapLibre may ask for, 256 codepoints each", () => {
    const ranges = glyphRanges();

    expect(ranges).toHaveLength(256);
    expect(ranges[0]).toBe("0-255.pbf");
    expect(ranges[1]).toBe("256-511.pbf");
    expect(ranges.at(-1)).toBe("65280-65535.pbf");
  });
});

describe("the map's assets", () => {
  let extracted: string;
  let out: string;

  beforeEach(async () => {
    extracted = await mkdtemp(join(tmpdir(), "nothomealone-basemaps-assets-"));
    out = await mkdtemp(join(tmpdir(), "nothomealone-map-assets-"));
    await fakeArchive();
  });

  afterEach(async () => {
    await rm(extracted, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  });

  async function put(path: string, text = path): Promise<void> {
    await mkdir(dirname(join(extracted, path)), { recursive: true });
    await writeFile(join(extracted, path), text, { mode: 0o600 });
  }

  /** basemaps-assets as its tarball unpacks, without its top folder, and what isn't shipped. */
  async function fakeArchive(): Promise<void> {
    for (const stack of fontStacks.filter((name) => name !== DEVANAGARI)) {
      for (const range of glyphRanges()) await put(`fonts/${stack}/${range}`);
    }
    await mkdir(join(extracted, "fonts", DEVANAGARI));
    for (const range of glyphRanges()) {
      if (devanagariOwn.includes(range)) await put(`fonts/${DEVANAGARI}/${range}`);
      else
        await symlink(`../Noto Sans Regular/${range}`, join(extracted, "fonts", DEVANAGARI, range));
    }
    for (const version of ["v3", "v4"]) {
      for (const flavour of ["light", "dark", "black", "white", "grayscale"]) {
        for (const suffix of [".json", ".png", "@2x.json", "@2x.png"]) {
          await put(`sprites/${version}/${flavour}${suffix}`);
        }
      }
    }
    await put("fonts/OFL.txt", "SIL Open Font License, Version 1.1");
    await put("fonts/Noto Sans Bold/0-255.pbf");
    await put("README.md", "## License");
    await put("scripts/LICENSE.md");
    await put("fonts.json");
  }

  it("takes every glyph range of the style's font stacks, the light and dark v4 sprites and the licences", async () => {
    await writeMapAssets(extracted, await selectMapAssets(extracted), join(out, "map-assets"));

    const files = await written(join(out, "map-assets"));
    const fonts = fontStacks.flatMap((stack) =>
      glyphRanges().map((range) => `fonts/${stack}/${range}`),
    );
    const sprites = ["dark", "light"].flatMap((flavour) =>
      [".json", ".png", "@2x.json", "@2x.png"].map((suffix) => `sprites/v4/${flavour}${suffix}`),
    );
    const licences = [
      "LICENSES/basemaps-assets-README.md",
      "LICENSES/fonts-OFL.txt",
      "LICENSES/sprites-MIT.txt",
    ];
    expect(files).toEqual([...licences, ...fonts, ...sprites].toSorted());
    expect(fontStacks).toEqual([
      "Noto Sans Regular",
      "Noto Sans Medium",
      "Noto Sans Italic",
      DEVANAGARI,
    ]);
  });

  it("copies files 0644 and keeps the Devanagari stack's links to Regular's ranges", async () => {
    const target = join(out, "map-assets");

    await writeMapAssets(extracted, await selectMapAssets(extracted), target);

    const regular = join(target, "fonts", "Noto Sans Regular", "0-255.pbf");
    expect(await readFile(regular, "utf8")).toBe("fonts/Noto Sans Regular/0-255.pbf");
    expect((await lstat(regular)).mode & 0o777).toBe(0o644);
    const linked = join(target, "fonts", DEVANAGARI, "0-255.pbf");
    expect((await lstat(linked)).isSymbolicLink()).toBe(true);
    expect(await readlink(linked)).toBe("../Noto Sans Regular/0-255.pbf");
    expect(await readFile(linked, "utf8")).toBe("fonts/Noto Sans Regular/0-255.pbf");
    const own = join(target, "fonts", DEVANAGARI, "62720-62975.pbf");
    expect((await lstat(own)).isFile()).toBe(true);
    expect(await readFile(join(target, "LICENSES", "fonts-OFL.txt"), "utf8")).toContain(
      "SIL Open Font License",
    );
    expect(await readFile(join(target, "LICENSES", "sprites-MIT.txt"), "utf8")).toContain(
      "The MIT License (MIT)",
    );
  });

  it("puts them in the release folder's map-assets/, with every entry the release requires", async () => {
    const built = join(out, "built");
    await writeMapAssets(extracted, await selectMapAssets(extracted), built);
    const stage = join(out, "stage");

    await installMapAssets(built, stage);

    const files = (await written(join(stage, "map-assets"))).map((path) => `map-assets/${path}`);
    const required = requiredEntries.filter((entry) => entry.startsWith("map-assets/"));
    expect(required.length).toBeGreaterThan(0);
    expect(files).toEqual(expect.arrayContaining(required));
    const link = join(stage, "map-assets", "fonts", DEVANAGARI, "0-255.pbf");
    expect(await readlink(link)).toBe("../Noto Sans Regular/0-255.pbf");
  });

  it("names each missing glyph range, sprite and licence", async () => {
    await rm(join(extracted, "fonts", "Noto Sans Italic", "65280-65535.pbf"));
    await rm(join(extracted, "sprites", "v4", "dark@2x.png"));
    await rm(join(extracted, "fonts", "OFL.txt"));

    const failure = selectMapAssets(extracted);

    await expect(failure).rejects.toThrow(MapAssetsError);
    await expect(failure).rejects.toThrow(/fonts\/Noto Sans Italic\/65280-65535\.pbf is missing/);
    await expect(failure).rejects.toThrow(/sprites\/v4\/dark@2x\.png is missing/);
    await expect(failure).rejects.toThrow(/fonts\/OFL\.txt is missing/);
  });

  it("refuses a link outside the chosen font stacks, or to a range that isn't there", async () => {
    const outside = join(extracted, "fonts", DEVANAGARI, "256-511.pbf");
    await rm(outside);
    await symlink("../../../etc/passwd", outside);
    const dangling = join(extracted, "fonts", DEVANAGARI, "512-767.pbf");
    await rm(dangling);
    await symlink("../Noto Sans Regular/768-1023.pbf", dangling);
    const broken = join(extracted, "fonts", DEVANAGARI, "1024-1279.pbf");
    await rm(join(extracted, "fonts", "Noto Sans Regular", "1024-1279.pbf"));

    const failure = selectMapAssets(extracted);

    await expect(failure).rejects.toThrow(
      "Devanagari Regular v1/256-511.pbf links to ../../../etc/passwd, not to the same range",
    );
    await expect(failure).rejects.toThrow(
      "Devanagari Regular v1/512-767.pbf links to ../Noto Sans Regular/768-1023.pbf, not",
    );
    await expect(failure).rejects.toThrow("Noto Sans Regular/1024-1279.pbf is missing");
    expect((await lstat(broken)).isSymbolicLink()).toBe(true);
    await expect(failure).rejects.toThrow(
      "Devanagari Regular v1/1024-1279.pbf links to ../Noto Sans Regular/1024-1279.pbf, not",
    );
  });
});
