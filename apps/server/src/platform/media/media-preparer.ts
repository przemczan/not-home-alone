import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { ConcurrencyLimit } from "../concurrency-limit.ts";
import type { Logger } from "../logger.ts";
import { videoContainerOf, videoContainers, type Ffmpeg, type VideoContainer } from "./ffmpeg.ts";
import type {
  MediaCopies,
  MediaFile,
  MediaSource,
  ModuleMedia,
  PreparedMedia,
} from "./module-media.ts";
import type { CopyPaths, ImageFormat, ImagePaths, ImageSize, SharpImages } from "./sharp-images.ts";

/** The media type the server gives each image format it writes. */
const imageMediaTypes: Readonly<Record<ImageFormat, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  tiff: "image/tiff",
};

/** A file made in the job's work folder, to be handed to `store`. */
interface MadeFile {
  readonly path: string;
  readonly name: string;
  readonly mediaType: string;
}

interface MadeCopies extends ImageSize {
  readonly thumbnail: MadeFile;
  readonly display: MadeFile;
}

/** What a job made, before any of it is stored. */
type Made =
  | { readonly kind: "image"; readonly original: MadeFile; readonly copies: MadeCopies }
  | { readonly kind: "video"; readonly original: MadeFile; readonly copies: MadeCopies | null };

export interface MediaPreparerDependencies {
  /** The server's one media slot, which avatars take too. */
  readonly limit: ConcurrencyLimit;
  readonly images: SharpImages;
  readonly ffmpeg: Ffmpeg;
  /** `media-work/` in the data folder, emptied at start by {@link emptyMediaWork}. */
  readonly workFolder: string;
  readonly logger: Logger;
}

/**
 * {@link ModuleMedia} with sharp and the bundled ffmpeg. Each job copies the member's file into a
 * folder of its own under `media-work/`, makes every file there, then hands them to `store`, and
 * removes the folder whatever happened. Log lines never name a member's file.
 */
export class MediaPreparer implements ModuleMedia {
  readonly #dependencies: MediaPreparerDependencies;

  constructor(dependencies: MediaPreparerDependencies) {
    this.#dependencies = dependencies;
  }

  prepare<Stored>(
    source: MediaSource,
    store: (file: MediaFile) => Promise<Stored>,
  ): Promise<PreparedMedia<Stored>> {
    return this.#dependencies.limit.run(async () => {
      const work = await mkdtemp(join(this.#dependencies.workFolder, "job-"));
      try {
        const input = join(work, "source");
        await pipeline(await source.open(), createWriteStream(input, { flags: "wx", mode: 0o600 }));
        const made = await this.#made(input, source.name, work);
        return made === undefined ? { kind: "plain" } : await stored(made, store);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    });
  }

  /** What the bytes are routes them; `undefined` when the file stays plain. */
  async #made(input: string, name: string, work: string): Promise<Made | undefined> {
    const { images, ffmpeg } = this.#dependencies;
    const sniffed = await images.sniff(input);
    if (sniffed?.kind === "image") return this.#image(input, name, sniffed.format, work);
    if (!ffmpeg.isAvailable()) return undefined;
    if (sniffed?.kind === "heic") return this.#heic(input, name, work);
    return this.#video(input, name, work);
  }

  async #image(
    input: string,
    name: string,
    format: ImageFormat,
    work: string,
  ): Promise<Made | undefined> {
    const paths: ImagePaths = { original: join(work, "original"), ...copyPaths(work) };
    try {
      const size = await this.#dependencies.images.image(input, format, paths);
      const original = { path: paths.original, name, mediaType: imageMediaTypes[format] };
      return { kind: "image", original, copies: madeCopies(paths, name, size) };
    } catch (error) {
      this.#dependencies.logger.warn(
        { err: error, format },
        "An image couldn't be prepared; it is shared as a plain file",
      );
      return undefined;
    }
  }

  async #heic(input: string, name: string, work: string): Promise<Made | undefined> {
    const paths: ImagePaths = { original: join(work, "original.jpg"), ...copyPaths(work) };
    try {
      const png = await this.#dependencies.ffmpeg.decodeHeic(input);
      const size = await this.#dependencies.images.decodedHeic(png, paths);
      const original = {
        path: paths.original,
        name: heicOriginalName(name),
        mediaType: "image/jpeg",
      };
      return { kind: "image", original, copies: madeCopies(paths, name, size) };
    } catch (error) {
      this.#dependencies.logger.warn(
        { err: error },
        "A HEIC photo couldn't be prepared; it is shared as a plain file",
      );
      return undefined;
    }
  }

  async #video(input: string, name: string, work: string): Promise<Made | undefined> {
    const { ffmpeg, logger } = this.#dependencies;
    const probed = await ffmpeg.probe(input).catch((error: unknown) => {
      // Most files that reach here are no video at all.
      logger.debug({ err: error }, "ffprobe couldn't read a file; it is shared as a plain file");
      return undefined;
    });
    const container = probed === undefined ? undefined : videoContainerOf(probed);
    if (probed === undefined || container === undefined) return undefined;
    const stripped = join(work, `video${videoContainers[container].extensions[0]}`);
    try {
      await ffmpeg.strip(input, stripped, container);
    } catch (error) {
      logger.warn(
        { err: error, container },
        "A video couldn't be stripped; it is shared as a plain file",
      );
      return undefined;
    }
    const original = {
      path: stripped,
      name: videoName(name, container),
      mediaType: videoContainers[container].mediaType,
    };
    return {
      kind: "video",
      original,
      copies: await this.#posterCopies(stripped, probed.durationSeconds, name, work),
    };
  }

  /** A failed poster means no copies, never a refused video. */
  async #posterCopies(
    video: string,
    durationSeconds: number | undefined,
    name: string,
    work: string,
  ): Promise<MadeCopies | null> {
    const paths = copyPaths(work);
    try {
      const png = await this.#dependencies.ffmpeg.poster(video, durationSeconds);
      const size = await this.#dependencies.images.poster(png, paths);
      return madeCopies(paths, name, size);
    } catch (error) {
      this.#dependencies.logger.warn(
        { err: error },
        "A video's poster couldn't be made; it has none",
      );
      return null;
    }
  }
}

/**
 * Empties `media-work/` at start: a job the server stopped in left its folder there. Run before the
 * server takes files, with the data volume's lock held.
 */
export async function emptyMediaWork(folder: string): Promise<void> {
  for (const name of await readdir(folder)) {
    await rm(join(folder, name), { recursive: true, force: true });
  }
}

/** Stores the original, then the thumbnail, then the display copy. */
async function stored<Stored>(
  made: Made,
  store: (file: MediaFile) => Promise<Stored>,
): Promise<PreparedMedia<Stored>> {
  const original = await store(mediaFile(made.original));
  if (made.kind === "image") {
    return { kind: "image", original, copies: await storedCopies(made.copies, store) };
  }
  const copies = made.copies === null ? null : await storedCopies(made.copies, store);
  return { kind: "video", original, copies };
}

async function storedCopies<Stored>(
  copies: MadeCopies,
  store: (file: MediaFile) => Promise<Stored>,
): Promise<MediaCopies<Stored>> {
  const thumbnail = await store(mediaFile(copies.thumbnail));
  const display = await store(mediaFile(copies.display));
  return { thumbnail, display, width: copies.width, height: copies.height };
}

function mediaFile(made: MadeFile): MediaFile {
  return { name: made.name, mediaType: made.mediaType, open: () => createReadStream(made.path) };
}

function copyPaths(work: string): CopyPaths {
  return { thumbnail: join(work, "thumbnail.webp"), display: join(work, "display.webp") };
}

function madeCopies(paths: CopyPaths, name: string, size: ImageSize): MadeCopies {
  const base = baseName(name);
  return {
    thumbnail: { path: paths.thumbnail, name: `${base}-thumbnail.webp`, mediaType: "image/webp" },
    display: { path: paths.display, name: `${base}-display.webp`, mediaType: "image/webp" },
    width: size.width,
    height: size.height,
  };
}

/** `IMG_0042.HEIC` as `IMG_0042.jpg`, as 0009 has "Download original" offer it. */
export function heicOriginalName(name: string): string {
  const replaced = name.replace(/\.hei[cf]$/iu, ".jpg");
  return replaced === name ? `${name}.jpg` : replaced;
}

/** The member's name, with the container's extension when it had another or none. */
export function videoName(name: string, container: VideoContainer): string {
  const { extensions } = videoContainers[container];
  const extension = /\.[^.]*$/u.exec(name)?.[0].toLowerCase();
  if (extension !== undefined && extensions.some((each) => each === extension)) return name;
  return `${baseName(name)}${extensions[0]}`;
}

/** The name without its extension, or whole when that would leave nothing. */
function baseName(name: string): string {
  const base = name.replace(/\.[^.]*$/u, "");
  return base === "" ? name : base;
}
