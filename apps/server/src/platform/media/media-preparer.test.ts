import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { crc32 } from "node:zlib";
import sharp, { type Metadata, type Sharp } from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { modules as instanceModules } from "../../modules.ts";
import {
  mediaFixtures,
  probedTags,
  recordingLogger,
  streamMd5,
  testFfmpegDir,
  WARN,
  type ProbedTags,
} from "../../test-support/media.ts";
import { buildTestApp, silentLogger } from "../../test-support/test-app.ts";
import type { ConcurrencyLimit } from "../concurrency-limit.ts";
import type { Logger } from "../logger.ts";
import { Ffmpeg } from "./ffmpeg.ts";
import { MediaProcessingBusy, mediaLimit } from "./media-limit.ts";
import { emptyMediaWork, heicOriginalName, MediaPreparer, videoName } from "./media-preparer.ts";
import type { MediaFile, ModuleMedia, PreparedMedia } from "./module-media.ts";
import { IMAGE_MAX_PIXELS, SharpImages } from "./sharp-images.ts";

/** A file `store` was handed, read whole. */
interface Stored {
  readonly name: string;
  readonly mediaType: string;
  readonly bytes: Buffer;
}

let folder: string;
let workFolder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "nothomealone-media-"));
  workFolder = join(folder, "media-work");
  await mkdir(workFolder);
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function preparer(
  options: { ffmpegDir?: string; limit?: ConcurrencyLimit; logger?: Logger } = {},
): Promise<MediaPreparer> {
  const logger = options.logger ?? silentLogger;
  return new MediaPreparer({
    limit: options.limit ?? mediaLimit(),
    images: new SharpImages(),
    ffmpeg: await Ffmpeg.find({ folder: options.ffmpegDir ?? testFfmpegDir(), logger }),
    workFolder,
    logger,
  });
}

/** Prepares the bytes as a member's file named `name`, and checks no work file stayed. */
async function prepared(
  media: ModuleMedia,
  name: string,
  bytes: Buffer,
): Promise<{ result: PreparedMedia<Stored>; stored: Stored[] }> {
  const stored: Stored[] = [];
  const result = await media.prepare(
    { name, open: async () => Readable.from([bytes]) },
    async (file) => {
      const entry = {
        name: file.name,
        mediaType: file.mediaType,
        bytes: await buffer(file.open()),
      };
      stored.push(entry);
      return entry;
    },
  );
  expect(await readdir(workFolder)).toEqual([]);
  return { result, stored };
}

async function fixture(name: string): Promise<Buffer> {
  return readFile(join(mediaFixtures, name));
}

/** What sharp reads of a stored file. */
function metadataOf(file: Stored): Promise<Metadata> {
  return sharp(file.bytes, { animated: true }).metadata();
}

/** The image's result, failing the test for any other. */
function imageOf(result: PreparedMedia<Stored>) {
  if (result.kind !== "image") throw new Error(`Expected an image, got ${result.kind}`);
  return result;
}

function videoOf(result: PreparedMedia<Stored>) {
  if (result.kind !== "video") throw new Error(`Expected a video, got ${result.kind}`);
  return result;
}

/** No EXIF (location, make, model, times), XMP or IPTC is left, and no turn. */
function expectNoMetadata(metadata: Metadata): void {
  expect(metadata.exif).toBeUndefined();
  expect(metadata.xmp).toBeUndefined();
  expect(metadata.iptc).toBeUndefined();
  // A TIFF always has an Orientation tag; 1 is upright.
  expect([undefined, 1]).toContain(metadata.orientation);
}

/** No metadata is left but the colour profile. */
function expectNoMetadataButProfile(metadata: Metadata): void {
  expectNoMetadata(metadata);
  expect(metadata.icc).toBeDefined();
}

const RED = { r: 255, g: 0, b: 0 };
const BLUE = { r: 0, g: 0, b: 255 };

/** A phone's EXIF: its make, model, time and location. */
const phoneExif = {
  IFD0: { Make: "Phone", Model: "Camera", DateTime: "2026:12:01 10:00:00" },
  IFD2: { DateTimeOriginal: "2026:12:01 10:00:00" },
  IFD3: {
    GPSLatitudeRef: "N",
    GPSLatitude: "52/1 13/1 0/1",
    GPSLongitudeRef: "E",
    GPSLongitude: "21/1 0/1 0/1",
  },
};

/** A 2400×1800 photo, red on its left half, as `encode` writes it, with a P3 profile and the EXIF. */
function photo(width = 2400, height = 1800): Sharp {
  return sharp({ create: { width, height, channels: 3, background: BLUE } })
    .composite([
      {
        input: { create: { width: width / 2, height, channels: 3, background: RED } },
        left: 0,
        top: 0,
      },
    ])
    .withIccProfile("p3")
    .withExif(phoneExif);
}

/** A sideways JPEG photo whose EXIF says to turn it 90° clockwise, as a phone's. */
async function sidewaysJpeg(): Promise<Buffer> {
  const flat = await photo().jpeg().toBuffer();
  return sharp(flat).withExifMerge(phoneExif).withMetadata({ orientation: 6 }).jpeg().toBuffer();
}

describe("images", () => {
  it("stores a JPEG upright without its EXIF but with its profile, and makes 400 and 1600 px WebP copies", async () => {
    const input = await sidewaysJpeg();
    const before = await sharp(input).metadata();
    expect(before).toMatchObject({ width: 2400, height: 1800, orientation: 6 });
    expect(before.exif).toBeDefined();
    expect(before.icc).toBeDefined();

    const { result, stored } = await prepared(await preparer(), "IMG_0042.JPG", input);

    const image = imageOf(result);
    expect(stored.map(({ name, mediaType }) => [name, mediaType])).toEqual([
      ["IMG_0042.JPG", "image/jpeg"],
      ["IMG_0042-thumbnail.webp", "image/webp"],
      ["IMG_0042-display.webp", "image/webp"],
    ]);
    expect(image.original).toBe(stored[0]);
    expect(image.copies).toMatchObject({ width: 1800, height: 2400 });
    const original = await metadataOf(image.original);
    expect(original).toMatchObject({ format: "jpeg", width: 1800, height: 2400 });
    expectNoMetadataButProfile(original);
    const thumbnail = await metadataOf(image.copies.thumbnail);
    expect(thumbnail).toMatchObject({ format: "webp", width: 300, height: 400 });
    expectNoMetadataButProfile(thumbnail);
    const display = await metadataOf(image.copies.display);
    expect(display).toMatchObject({ format: "webp", width: 1200, height: 1600 });
    expectNoMetadataButProfile(display);
    // Turned clockwise, the left half shows on top.
    expect(await colourAt(image.original.bytes, 900, 100)).toBe("red");
    expect(await colourAt(image.original.bytes, 900, 2300)).toBe("blue");
  });

  it("turns the fixture photo upright without its location and never enlarges a small one", async () => {
    const { result } = await prepared(
      await preparer(),
      "photo.jpg",
      await fixture("photo-orientation6-gps-icc.jpg"),
    );
    const image = imageOf(result);
    const original = await metadataOf(image.original);
    expect(original).toMatchObject({ format: "jpeg", width: 240, height: 320 });
    expectNoMetadataButProfile(original);
    for (const copy of [image.copies.thumbnail, image.copies.display]) {
      const metadata = await metadataOf(copy);
      expect(metadata).toMatchObject({ format: "webp", width: 240, height: 320 });
      expectNoMetadataButProfile(metadata);
    }
    expect(image.copies).toMatchObject({ width: 240, height: 320 });
  });

  it.each([
    ["PNG", "png", "image/png", (image: Sharp) => image.png()],
    ["WebP", "webp", "image/webp", (image: Sharp) => image.webp()],
    ["AVIF", "heif", "image/avif", (image: Sharp) => image.avif({ effort: 0 })],
    ["TIFF", "tiff", "image/tiff", (image: Sharp) => image.tiff()],
  ] as const)(
    "keeps a %s in its own format, without its EXIF, with its profile and copies",
    async (name, format, mediaType, encode) => {
      const input = await encode(photo(2000, 1000)).toBuffer();
      // libvips writes no EXIF into a TIFF, so only the other formats carry the phone's.
      expect(input.includes("Camera")).toBe(name !== "TIFF");

      const { result, stored } = await prepared(await preparer(), "picture", input);

      const image = imageOf(result);
      expect(stored.map((file) => file.mediaType)).toEqual([mediaType, "image/webp", "image/webp"]);
      const original = await metadataOf(image.original);
      expect(original).toMatchObject({ format, width: 2000, height: 1000 });
      expectNoMetadataButProfile(original);
      expect(image.original.bytes.includes("Camera")).toBe(false);
      expect(await metadataOf(image.copies.thumbnail)).toMatchObject({ width: 400, height: 200 });
      expect(await metadataOf(image.copies.display)).toMatchObject({ width: 1600, height: 800 });
      expect(image.copies).toMatchObject({ width: 2000, height: 1000 });
    },
  );

  it("keeps every frame of an animated GIF, in the original and the copies", async () => {
    // Three frames, red, green and blue, stacked.
    const frame = 480 * 360 * 3;
    const frames = Buffer.alloc(frame * 3);
    for (let index = 0; index < frames.length; index += 3)
      frames[index + Math.floor(index / frame)] = 255;
    const input = await sharp(frames, {
      raw: { width: 480, height: 1080, channels: 3, pageHeight: 360 },
    })
      .gif({ delay: [100, 100, 100], loop: 0 })
      .toBuffer();
    expect(await sharp(input).metadata()).toMatchObject({ pages: 3 });

    const { result, stored } = await prepared(await preparer(), "party.gif", input);

    const image = imageOf(result);
    expect(stored.map((file) => file.mediaType)).toEqual(["image/gif", "image/webp", "image/webp"]);
    expect(await metadataOf(image.original)).toMatchObject({
      format: "gif",
      pages: 3,
      width: 480,
      pageHeight: 360,
    });
    expect(await metadataOf(image.copies.thumbnail)).toMatchObject({
      format: "webp",
      pages: 3,
      width: 400,
      pageHeight: 300,
    });
    expect(await metadataOf(image.copies.display)).toMatchObject({
      pages: 3,
      width: 480,
      pageHeight: 360,
    });
    expect(image.copies).toMatchObject({ width: 480, height: 360 });
  });

  it("keeps plain an image over the pixel limit, bytes that aren't one, an SVG and a PDF", async () => {
    const media = await preparer();
    const huge = await pngClaiming(20_000, 10_000);
    expect(20_000 * 10_000).toBeGreaterThan(IMAGE_MAX_PIXELS);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    for (const [name, bytes] of [
      ["panorama.png", huge],
      ["photo.jpg", Buffer.from("not an image at all")],
      ["drawing.svg", svg],
      ["letter.pdf", Buffer.from("%PDF-1.4\n%%EOF\n")],
    ] as const) {
      const { result, stored } = await prepared(media, name, bytes);
      expect(result).toEqual({ kind: "plain" });
      expect(stored).toEqual([]);
    }
  });
});

describe("HEIC", () => {
  it("stores the photo as an upright JPEG named .jpg, without its Exif, with its profile and copies", async () => {
    const { result, stored } = await prepared(
      await preparer(),
      "IMG_0042.HEIC",
      await fixture("photo-gps-icc.heic"),
    );

    const image = imageOf(result);
    expect(stored.map(({ name, mediaType }) => [name, mediaType])).toEqual([
      ["IMG_0042.jpg", "image/jpeg"],
      ["IMG_0042-thumbnail.webp", "image/webp"],
      ["IMG_0042-display.webp", "image/webp"],
    ]);
    // The README: 320×240 coded, `irot` 1 turns it to 240×320.
    const original = await metadataOf(image.original);
    expect(original).toMatchObject({ format: "jpeg", width: 240, height: 320 });
    expectNoMetadataButProfile(original);
    // ffmpeg's PNG carries the HEIC's Exif; none of it reaches the JPEG.
    expect(image.original.bytes.toString("latin1")).not.toMatch(/Apple|iPhone/u);
    for (const copy of [image.copies.thumbnail, image.copies.display]) {
      const metadata = await metadataOf(copy);
      expect(metadata).toMatchObject({ format: "webp", width: 240, height: 320 });
      expectNoMetadataButProfile(metadata);
    }
    expect(image.copies).toMatchObject({ width: 240, height: 320 });
    // Both fixtures are the same picture: the HEIC turned anticlockwise, the JPEG clockwise, so
    // the HEIC upright is the JPEG upright turned half round.
    const jpeg = await sharp(await fixture("photo-orientation6-gps-icc.jpg"))
      .autoOrient()
      .toBuffer();
    const halfRound = await sharp(jpeg).rotate(180).toBuffer();
    expect(await difference(image.original.bytes, halfRound)).toBeLessThan(
      (await difference(image.original.bytes, jpeg)) / 2,
    );
  });

  it("names the original .jpg in place of .heic or .heif, or after any other name", () => {
    expect(heicOriginalName("IMG_0042.HEIC")).toBe("IMG_0042.jpg");
    expect(heicOriginalName("photo.heif")).toBe("photo.jpg");
    expect(heicOriginalName("photo")).toBe("photo.jpg");
    expect(heicOriginalName("photo.heic.bak")).toBe("photo.heic.bak.jpg");
  });
});

/** Format and stream tags whose names tell where, who or when a video was made. */
const IDENTIFYING_TAG = /location|6709|make|model|creation_time|date|software/iu;

function tagNames(probed: ProbedTags): string[] {
  return [probed.format.tags, ...probed.streams.map((stream) => stream.tags)].flatMap((tags) =>
    Object.keys(tags ?? {}),
  );
}

function rotationOf(probed: ProbedTags): unknown {
  const video = probed.streams.find((stream) => stream.codec_type === "video");
  return video?.side_data_list?.find((side) => side["side_data_type"] === "Display Matrix")?.[
    "rotation"
  ];
}

describe("videos", () => {
  it.each([
    [
      "video-hevc-rotated.mov",
      "clip.MOV",
      { name: "clip.MOV", mediaType: "video/quicktime", brand: "qt  " },
      { width: 180, height: 320 },
    ],
    [
      "video-h264-loci.mp4",
      "clip.mp4",
      { name: "clip.mp4", mediaType: "video/mp4", brand: "isom" },
      { width: 320, height: 180 },
    ],
    [
      "video-vp9-location.webm",
      "clip.webm",
      { name: "clip.webm", mediaType: "video/webm", brand: undefined },
      { width: 320, height: 180 },
    ],
  ] as const)(
    "strips %s's location, make, model and times by stream copy, in its own container, with a poster",
    async (fixtureName, name, expected, size) => {
      const input = join(mediaFixtures, fixtureName);
      const before = await probedTags(input);
      expect(tagNames(before).some((tag) => IDENTIFYING_TAG.test(tag))).toBe(true);

      const { result, stored } = await prepared(await preparer(), name, await readFile(input));

      const video = videoOf(result);
      expect(stored.map((file) => [file.name, file.mediaType])).toEqual([
        [expected.name, expected.mediaType],
        ["clip-thumbnail.webp", "image/webp"],
        ["clip-display.webp", "image/webp"],
      ]);
      const output = join(folder, `stripped-${fixtureName}`);
      await writeFile(output, video.original.bytes);
      const after = await probedTags(output);
      expect(tagNames(after).filter((tag) => IDENTIFYING_TAG.test(tag))).toEqual([]);
      expect(JSON.stringify(after)).not.toMatch(/52\.22|21\.01|2026|Apple|samsung/u);
      // Nor in a box ffprobe doesn't read: the bytes hold none of the fixture's text.
      expect(video.original.bytes.toString("latin1")).not.toMatch(
        /52\.2297|ISO6709|Apple|iPhone|samsung|SM-S921B/u,
      );
      expect(after.format.tags?.["major_brand"]).toBe(expected.brand);
      expect(rotationOf(after)).toEqual(rotationOf(before));
      for (const stream of ["v", "a"] as const) {
        expect(await streamMd5(output, stream)).toBe(await streamMd5(input, stream));
      }

      expect(video.copies).toMatchObject(size);
      for (const copy of [video.copies?.thumbnail, video.copies?.display]) {
        if (copy === undefined) throw new Error("No poster copies");
        const metadata = await metadataOf(copy);
        expect(metadata).toMatchObject({ format: "webp", ...size });
        expectNoMetadata(metadata);
      }
    },
  );

  it("keeps the MOV's display rotation of 90", async () => {
    const { result } = await prepared(
      await preparer(),
      "clip.mov",
      await fixture("video-hevc-rotated.mov"),
    );
    const output = join(folder, "stripped.mov");
    await writeFile(output, videoOf(result).original.bytes);
    expect(rotationOf(await probedTags(output))).toBe(90);
  });

  it("gives a video whose poster fails no copies, never a refusal", async () => {
    // ffprobe and the strip run for real; every run that writes a PNG fails.
    const tools = join(folder, "bin");
    await mkdir(tools);
    await symlink(join(testFfmpegDir(), "ffprobe"), join(tools, "ffprobe"));
    const real = JSON.stringify(join(testFfmpegDir(), "ffmpeg"));
    const script = `#!/bin/sh\nfor arg; do [ "$arg" = pipe:1 ] && exit 1; done\nexec ${real} "$@"\n`;
    await writeFile(join(tools, "ffmpeg"), script, { mode: 0o755 });

    const { result, stored } = await prepared(
      await preparer({ ffmpegDir: tools }),
      "clip.mp4",
      await fixture("video-h264-loci.mp4"),
    );

    expect(videoOf(result).copies).toBeNull();
    expect(stored.map((file) => file.mediaType)).toEqual(["video/mp4"]);
  });

  it("names the video with its container's extension when it had another or none", () => {
    expect(videoName("clip.MOV", "mov")).toBe("clip.MOV");
    expect(videoName("clip.m4v", "mp4")).toBe("clip.m4v");
    expect(videoName("clip.mov", "mp4")).toBe("clip.mp4");
    expect(videoName("clip", "webm")).toBe("clip.webm");
  });
});

describe("without ffmpeg", () => {
  it("shares video and HEIC as plain files, after one warning at start", async () => {
    const empty = join(folder, "no-ffmpeg");
    await mkdir(empty);
    const { logger, lines } = recordingLogger();
    const media = await preparer({ ffmpegDir: empty, logger });
    for (const [name, file] of [
      ["clip.mov", "video-hevc-rotated.mov"],
      ["IMG_0042.HEIC", "photo-gps-icc.heic"],
    ] as const) {
      const { result, stored } = await prepared(media, name, await fixture(file));
      expect(result).toEqual({ kind: "plain" });
      expect(stored).toEqual([]);
    }
    expect(lines).toEqual([expect.objectContaining({ level: WARN, folder: empty })]);
  });

  it("gives modules the app's media port, checked against the test app's ffmpeg folder", async () => {
    const empty = join(folder, "no-ffmpeg");
    await mkdir(empty);
    const { logger, lines } = recordingLogger();
    let media: ModuleMedia | undefined;
    const server = await buildTestApp({
      ffmpegDir: empty,
      logger,
      // The first module's factory hands out the platform's media port.
      modules: instanceModules.map((create, index) =>
        index === 0
          ? (platform) => {
              media = platform.media;
              return create(platform);
            }
          : create,
      ),
    });
    try {
      if (media === undefined) throw new Error("No module was given the media port");
      const warnings = () => lines.filter((line) => Number(line["level"]) >= WARN);
      expect(warnings()).toEqual([expect.objectContaining({ folder: empty })]);
      const video = await media.prepare(
        {
          name: "clip.mov",
          open: async () => Readable.from([await fixture("video-hevc-rotated.mov")]),
        },
        () => Promise.reject(new Error("Nothing is stored")),
      );
      expect(video).toEqual({ kind: "plain" });
      expect(warnings()).toHaveLength(1);
    } finally {
      await server.close();
    }
  });
});

describe("the media slot", () => {
  it("lets a second job wait for the first", async () => {
    const media = await preparer();
    const gate = Promise.withResolvers<void>();
    const opened: string[] = [];
    const source = (name: string, bytes: Buffer, wait?: Promise<void>) => ({
      name,
      open: async () => {
        opened.push(name);
        await wait;
        return Readable.from([bytes]);
      },
    });
    const jpeg = await photo(800, 600).jpeg().toBuffer();
    const first = media.prepare(source("first.jpg", jpeg, gate.promise), storeBytes);
    const second = media.prepare(source("second.jpg", jpeg), storeBytes);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(opened).toEqual(["first.jpg"]);

    gate.resolve();
    expect((await first).kind).toBe("image");
    expect((await second).kind).toBe("image");
    expect(opened).toEqual(["first.jpg", "second.jpg"]);
  });

  it("refuses a job that waited past the queue timeout with MediaProcessingBusy", async () => {
    const media = await preparer({ limit: mediaLimit(100) });
    const gate = Promise.withResolvers<Readable>();
    const holding = media.prepare({ name: "slow.jpg", open: () => gate.promise }, async () => 1);
    const refused = media
      .prepare({ name: "next.jpg", open: async () => Readable.from([]) }, async () => 1)
      .catch((error: unknown) => error);
    expect(await refused).toBeInstanceOf(MediaProcessingBusy);
    expect(await refused).toMatchObject({ retryAfterSeconds: 1 });
    gate.resolve(Readable.from([Buffer.from("plain text")]));
    expect(await holding).toEqual({ kind: "plain" });
  });

  it("throws what store throws, removing its work files", async () => {
    const media = await preparer();
    const jpeg = await photo(800, 600).jpeg().toBuffer();
    const failing = media.prepare(
      { name: "photo.jpg", open: async () => Readable.from([jpeg]) },
      () => Promise.reject(new Error("The disk is full")),
    );
    await expect(failing).rejects.toThrow("The disk is full");
    expect(await readdir(workFolder)).toEqual([]);
  });
});

describe("emptyMediaWork", () => {
  it("removes what jobs the server stopped in left", async () => {
    await mkdir(join(workFolder, "job-1"));
    await writeFile(join(workFolder, "job-1", "source"), "left");
    await emptyMediaWork(workFolder);
    expect(await readdir(workFolder)).toEqual([]);
  });
});

/** A 1×1 PNG whose header says it is `width`×`height`, which only its header is read of. */
async function pngClaiming(width: number, height: number): Promise<Buffer> {
  const png = Buffer.from(
    await sharp({ create: { width: 1, height: 1, channels: 3, background: RED } })
      .png()
      .toBuffer(),
  );
  // IHDR's data follows the 8-byte signature, its length and its type; its CRC covers type and data.
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  png.writeUInt32BE(crc32(png.subarray(12, 29)), 29);
  return png;
}

async function colourAt(image: Buffer, x: number, y: number): Promise<"red" | "blue" | "other"> {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  const [r = 0, g = 0, b = 0] = data.subarray(offset, offset + 3);
  if (r > 200 && g < 80 && b < 80) return "red";
  if (b > 200 && r < 80 && g < 80) return "blue";
  return "other";
}

/** The mean difference of two same-sized pictures' pixels, 0 to 255. */
async function difference(first: Buffer, second: Buffer): Promise<number> {
  const [a, b] = await Promise.all([rawPixels(first), rawPixels(second)]);
  let sum = 0;
  for (let index = 0; index < a.length; index += 1)
    sum += Math.abs((a[index] ?? 0) - (b[index] ?? 0));
  return sum / a.length;
}

function rawPixels(image: Buffer): Promise<Buffer> {
  return sharp(image).removeAlpha().toColourspace("srgb").raw().toBuffer();
}

/** Stores a file as its bytes. */
function storeBytes(file: MediaFile): Promise<Buffer> {
  return buffer(file.open());
}
