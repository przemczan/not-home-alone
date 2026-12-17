import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { REFERENCES, sidePadding, STORE_SCREENS, writeStoreScreenshot } from "./store.ts";

describe("sidePadding", () => {
  it("pads a phone screen evenly to half its height", () => {
    expect(sidePadding({ width: 360, height: 780 })).toEqual({ left: 15, right: 15 });
  });

  it("puts an odd pixel on the right", () => {
    expect(sidePadding({ width: 360, height: 782 })).toEqual({ left: 15, right: 16 });
  });

  it("leaves a screen wide enough as it is", () => {
    expect(sidePadding({ width: 400, height: 780 })).toEqual({ left: 0, right: 0 });
  });
});

describe("writeStoreScreenshot", () => {
  let folder: string | undefined;
  afterEach(() => {
    if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
  });

  it("writes a 1170 x 2340 image without alpha, its edges run on", async () => {
    folder = mkdtempSync(path.join(tmpdir(), "store-screenshot-"));
    const reference = path.join(folder, "reference.png");
    // Red on its left edge, blue on its right, as a screen's bars and backgrounds would be.
    await sharp({
      create: { width: 360, height: 780, channels: 4, background: "#ff0000" },
    })
      .composite([
        {
          input: { create: { width: 180, height: 780, channels: 4, background: "#0000ff" } },
          left: 180,
          top: 0,
        },
      ])
      .png()
      .toFile(reference);
    const target = path.join(folder, "1.png");

    expect(await writeStoreScreenshot(reference, target)).toEqual({ width: 1170, height: 2340 });

    const image = sharp(target);
    expect((await image.metadata()).hasAlpha).toBe(false);
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number): number[] => {
      const at = (y * info.width + x) * info.channels;
      return [...data.subarray(at, at + 3)];
    };
    expect(pixel(0, 1000)).toEqual([255, 0, 0]);
    expect(pixel(1169, 1000)).toEqual([0, 0, 255]);
  });
});

describe("STORE_SCREENS", () => {
  it("names references that exist, 2 to 8 of them as Play takes", () => {
    expect(STORE_SCREENS.length).toBeGreaterThanOrEqual(2);
    expect(STORE_SCREENS.length).toBeLessThanOrEqual(8);
    for (const screen of STORE_SCREENS) {
      expect(existsSync(path.join(REFERENCES, `${screen}.png`)), screen).toBe(true);
    }
  });
});
