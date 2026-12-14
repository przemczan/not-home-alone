// The media step's samples: a 4K-class HEVC MOV, a 1080p H.264 MP4, a 12 MP HEIC and a 48 MP
// JPEG. No large media is committed. The JPEG is made at run time with sharp; the others come
// from a pinned list of downloads, checked by sha256, or, with none pinned or downloads off, are
// the small files the server's media tests use (apps/server/test-fixtures/media/README.md).
// Everything made or fetched lands in tools/load/out/media/, which git ignores.
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const mediaFixtureNames = ["hevc-mov", "h264-mp4", "heic", "jpeg-48mp"] as const;
export type MediaFixtureName = (typeof mediaFixtureNames)[number];

/** A download pinned by its sha256, used in place of a fixture's committed fallback. */
export interface PinnedSample {
  readonly fixture: MediaFixtureName;
  readonly url: string;
  readonly sha256: string;
  /** The file's name in out/media/ and in the message. */
  readonly name: string;
  readonly mediaType: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Empty on purpose: no public sample with a stable URL and a known sha256 was found for a 4K
 * HEVC MOV, a 1080p H.264 MP4 or a 12 MP HEIC, and the minimal ffmpeg the release ships can't
 * encode them. Until one is pinned here, those fixtures are the committed small files. Pin only
 * a file you downloaded and hashed yourself, from a source whose licence lets it be used.
 */
export const pinnedSamples: readonly PinnedSample[] = [];

/** Where a sample came from, as the step's report records it. */
export type SampleSource = "pinned" | "generated" | "committed";

/** The file a fixture is sent as, and what is known of it. */
export interface MediaSample {
  readonly fixture: MediaFixtureName;
  readonly source: SampleSource;
  readonly name: string;
  readonly path: string;
  readonly mediaType: string;
  readonly bytes: number;
  /** The coded picture's size, when known. */
  readonly width: number | null;
  readonly height: number | null;
}

interface CommittedFallback {
  readonly fixture: MediaFixtureName;
  readonly name: string;
  readonly mediaType: string;
  readonly width: number;
  readonly height: number;
}

const COMMITTED_DIRECTORY = fileURLToPath(
  new URL("../../../apps/server/test-fixtures/media/", import.meta.url),
);

/** The default folder for made and fetched samples, kept between runs. */
export const MEDIA_DIRECTORY = fileURLToPath(new URL("../out/media/", import.meta.url));

/** The coded sizes the fixtures' README gives. */
const committedFallbacks: readonly CommittedFallback[] = [
  {
    fixture: "hevc-mov",
    name: "video-hevc-rotated.mov",
    mediaType: "video/quicktime",
    width: 320,
    height: 180,
  },
  {
    fixture: "h264-mp4",
    name: "video-h264-loci.mp4",
    mediaType: "video/mp4",
    width: 320,
    height: 180,
  },
  { fixture: "heic", name: "photo-gps-icc.heic", mediaType: "image/heic", width: 320, height: 240 },
];

/** 8000 × 6000, a 48 MP phone sensor's 4:3. */
const JPEG_WIDTH = 8000;
const JPEG_HEIGHT = 6000;
const JPEG_NAME = "generated-48mp.jpg";

async function sampleOf(
  fixture: MediaFixtureName,
  source: SampleSource,
  file: { readonly name: string; readonly path: string; readonly mediaType: string },
  size: { readonly width: number; readonly height: number } | null,
): Promise<MediaSample> {
  return {
    fixture,
    source,
    ...file,
    bytes: (await stat(file.path)).size,
    width: size?.width ?? null,
    height: size?.height ?? null,
  };
}

/**
 * Makes the 48 MP JPEG once: grain blurred a little, so it compresses about as a photo does
 * rather than as flat colour or pure noise.
 */
async function generatedJpeg(directory: string): Promise<MediaSample> {
  const path = join(directory, JPEG_NAME);
  if (!existsSync(path)) {
    const part = `${path}.part`;
    await sharp({
      create: {
        width: JPEG_WIDTH,
        height: JPEG_HEIGHT,
        channels: 3,
        background: "#808080",
        noise: { type: "gaussian", mean: 128, sigma: 40 },
      },
    })
      .blur(1.5)
      .jpeg({ quality: 90 })
      .toFile(part);
    await rename(part, path);
  }
  return sampleOf(
    "jpeg-48mp",
    "generated",
    { name: JPEG_NAME, path, mediaType: "image/jpeg" },
    { width: JPEG_WIDTH, height: JPEG_HEIGHT },
  );
}

/** Downloads the pinned file once, refusing it when its sha256 isn't the pinned one. */
async function downloaded(pinned: PinnedSample, directory: string): Promise<string> {
  const path = join(directory, pinned.name);
  if (existsSync(path)) return path;
  const response = await fetch(pinned.url);
  if (!response.ok || response.body === null) {
    throw new Error(`${pinned.url} answered ${String(response.status)}`);
  }
  const part = `${path}.part`;
  const hash = createHash("sha256");
  const hashing = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), hashing, createWriteStream(part));
  const sha256 = hash.digest("hex");
  if (sha256 !== pinned.sha256) {
    await rm(part, { force: true });
    throw new Error(`${pinned.url} has sha256 ${sha256}, not the pinned ${pinned.sha256}`);
  }
  await rename(part, path);
  return path;
}

function committedFallback(fixture: MediaFixtureName): CommittedFallback {
  const fallback = committedFallbacks.find((candidate) => candidate.fixture === fixture);
  if (fallback === undefined) throw new Error(`Fixture ${fixture} has no committed fallback`);
  return fallback;
}

/**
 * The file a fixture is sent as: the 48 MP JPEG made here, a pinned download when one is pinned
 * and downloads are on, else the committed small file.
 */
export async function mediaSample(
  fixture: MediaFixtureName,
  options: { readonly directory: string; readonly download: boolean },
): Promise<MediaSample> {
  await mkdir(options.directory, { recursive: true });
  if (fixture === "jpeg-48mp") return generatedJpeg(options.directory);
  const pinned = pinnedSamples.find((candidate) => candidate.fixture === fixture);
  if (pinned !== undefined && options.download) {
    const path = await downloaded(pinned, options.directory);
    const file = { name: pinned.name, path, mediaType: pinned.mediaType };
    return sampleOf(fixture, "pinned", file, pinned);
  }
  const fallback = committedFallback(fixture);
  const path = join(COMMITTED_DIRECTORY, fallback.name);
  return sampleOf(
    fixture,
    "committed",
    { name: fallback.name, path, mediaType: fallback.mediaType },
    fallback,
  );
}
