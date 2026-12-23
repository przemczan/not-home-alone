/**
 * Writes the Android app's store screenshots (apps/mobile/fastlane/metadata/android/en-US/images/
 * phoneScreenshots/, which Google Play and F-Droid show) from the Roborazzi reference images of
 * apps/mobile/shared/screenshots/screens/, which `pnpm mobile:screenshots` records. The screens and
 * their order are STORE_SCREENS; every other image in the folder is removed.
 *
 * A reference is 360 x 780, and Play wants the long side to be at most twice the short side. Each
 * one is padded left and right to 390 x 780 by repeating its edge pixels, so the bars and
 * backgrounds run on, then scaled up three times with a Lanczos kernel to 1170 x 2340, without
 * alpha (apps/mobile/fastlane/README.md › Limits).
 *
 * Usage: node scripts/screenshots/store.ts
 */
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const REPOSITORY = path.join(import.meta.dirname, "..", "..");
export const REFERENCES = path.join(REPOSITORY, "apps/mobile/shared/screenshots/screens");
export const STORE_FOLDER = path.join(
  REPOSITORY,
  "apps/mobile/fastlane/metadata/android/en-US/images/phoneScreenshots",
);

/** The references the store shows, in order, by their name in REFERENCES without `.png`. */
export const STORE_SCREENS = [
  "3.1-today-five-tabs-light",
  "6.2-one-list-light",
  "6.2-shopping-mode-light",
  "10.1-month-light",
  "7.1-chats-light",
  "7.2-attachments-light",
  "9.1-tasks-light",
  "8.1-notes-light",
] as const;

/** Play's limit: the long side at most twice the short side. */
const MAXIMUM_ASPECT_RATIO = 2;
const SCALE = 3;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** How many pixels a reference of the size gets on its left and right to meet Play's aspect ratio. */
export function sidePadding({ width, height }: Size): {
  readonly left: number;
  readonly right: number;
} {
  const missing = Math.max(0, Math.ceil(height / MAXIMUM_ASPECT_RATIO) - width);
  const left = Math.floor(missing / 2);
  return { left, right: missing - left };
}

/** Writes one reference as a store screenshot. */
export async function writeStoreScreenshot(reference: string, target: string): Promise<Size> {
  const { width, height } = await sharp(reference).metadata();
  const { left, right } = sidePadding({ width, height });
  // Two pipelines, as sharp always resizes before it extends, whatever the order of the calls.
  const padded = await sharp(reference)
    .extend({ left, right, extendWith: "copy" })
    .png()
    .toBuffer();
  const written = await sharp(padded)
    .resize({ width: (width + left + right) * SCALE, kernel: "lanczos3" })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toFile(target);
  return { width: written.width, height: written.height };
}

/** Writes STORE_SCREENS as `1.png`, `2.png` and so on, and removes every other image there. */
export async function writeStoreScreenshots(): Promise<readonly string[]> {
  await mkdir(STORE_FOLDER, { recursive: true });
  const screens = STORE_SCREENS.map((screen, index) => ({
    screen,
    name: `${String(index + 1)}.png`,
  }));
  const written = screens.map(({ name }) => name);
  for (const name of await readdir(STORE_FOLDER)) {
    if (!written.includes(name)) await rm(path.join(STORE_FOLDER, name));
  }
  for (const { screen, name } of screens) {
    const target = path.join(STORE_FOLDER, name);
    const size = await writeStoreScreenshot(path.join(REFERENCES, `${screen}.png`), target);
    console.log(
      `${path.relative(REPOSITORY, target)}: ${screen}, ${String(size.width)} x ${String(size.height)}`,
    );
  }
  return written;
}

if (import.meta.main) await writeStoreScreenshots();
