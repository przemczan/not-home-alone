import { Readable } from "node:stream";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MediaProcessingBusy, mediaLimit, SharpImages } from "../../../../platform/media/index.ts";
import { UnreadableImage } from "../../ports/avatar-processor.ts";
import { SharpAvatarProcessor } from "./sharp-avatar-processor.ts";

const RED = { r: 255, g: 0, b: 0 };
const BLUE = { r: 0, g: 0, b: 255 };

/**
 * An 800×600 JPEG, red on its left half and blue on its right, whose EXIF says to turn it 90°
 * clockwise (orientation 6), so it shows 600×800 with red on top; and a location, as a phone's.
 */
async function sidewaysPhoto(): Promise<Buffer> {
  return sharp({ create: { width: 800, height: 600, channels: 3, background: BLUE } })
    .composite([
      {
        input: { create: { width: 400, height: 600, channels: 3, background: RED } },
        left: 0,
        top: 0,
      },
    ])
    .jpeg()
    .withExif({
      IFD0: { Make: "Phone", Model: "Camera" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "52/1 13/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "21/1 0/1 0/1",
      },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

async function colourAt(image: Buffer, x: number, y: number): Promise<"red" | "blue" | "other"> {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  const [r = 0, g = 0, b = 0] = data.subarray(offset, offset + 3);
  if (r > 200 && g < 60 && b < 60) return "red";
  if (b > 200 && r < 60 && g < 60) return "blue";
  return "other";
}

describe("SharpAvatarProcessor", () => {
  const processor = new SharpAvatarProcessor(mediaLimit(), new SharpImages());

  it("measures a photo and names its format", async () => {
    const photo = await sidewaysPhoto();
    expect(await processor.inspect(Readable.from([photo]))).toEqual({
      format: "jpeg",
      pixels: 480_000,
    });
    const gif = await sharp({ create: { width: 2, height: 3, channels: 3, background: RED } })
      .gif()
      .toBuffer();
    expect(await processor.inspect(Readable.from([gif]))).toEqual({ format: "other", pixels: 6 });
  });

  it("answers nothing for bytes that aren't an image", async () => {
    expect(await processor.inspect(Readable.from([Buffer.from("not an image")]))).toBeUndefined();
    await expect(
      processor.process(Readable.from([Buffer.from("not an image")])),
    ).rejects.toBeInstanceOf(UnreadableImage);
  });

  it("makes an upright 512 px square WebP with no metadata, location included", async () => {
    const photo = await sidewaysPhoto();
    const before = await sharp(photo).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif).toBeDefined();

    const avatar = await processor.process(Readable.from([photo]));

    const after = await sharp(avatar).metadata();
    expect(after).toMatchObject({ format: "webp", width: 512, height: 512 });
    expect(after.exif).toBeUndefined();
    expect(after.icc).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.iptc).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    // Turned upright, red shows on top across the whole width.
    expect(await colourAt(avatar, 10, 10)).toBe("red");
    expect(await colourAt(avatar, 501, 10)).toBe("red");
    expect(await colourAt(avatar, 10, 501)).toBe("blue");
    expect(await colourAt(avatar, 501, 501)).toBe("blue");
  });

  it("takes its turn in the server's one media slot, which images and videos share", async () => {
    const limit = mediaLimit(100);
    const gate = Promise.withResolvers<void>();
    const holding = limit.run(() => gate.promise);
    const waiting = new SharpAvatarProcessor(limit, new SharpImages()).inspect(
      Readable.from([await sidewaysPhoto()]),
    );
    await expect(waiting).rejects.toBeInstanceOf(MediaProcessingBusy);
    gate.resolve();
    await holding;
  });
});
