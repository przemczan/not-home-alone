import sharp, { type Metadata, type Sharp, type SharpOptions } from "sharp";
import { DISPLAY_SIZE, THUMBNAIL_SIZE } from "./module-media.ts";

/**
 * The largest image prepared: 100 megapixels, whose decode a 2 GB server still holds; a larger one,
 * as a panorama can be, is shared as a plain file.
 */
export const IMAGE_MAX_PIXELS = 100_000_000;

/** The image formats chat prepares with sharp, as sharp names them; AVIF is its `heif` with AV1. */
export const imageFormats = ["jpeg", "png", "webp", "avif", "gif", "tiff"] as const;
export type ImageFormat = (typeof imageFormats)[number];

/** What a file's header says it is: an image sharp prepares, or a HEIC for ffmpeg to decode first. */
export type SniffedImage =
  { readonly kind: "image"; readonly format: ImageFormat } | { readonly kind: "heic" };

/** The upright size of what a copy was made from, in pixels. */
export interface ImageSize {
  readonly width: number;
  readonly height: number;
}

/** Where the WebP copies are written. */
export interface CopyPaths {
  readonly thumbnail: string;
  readonly display: string;
}

/** Where the re-encoded original and the copies are written. */
export interface ImagePaths extends CopyPaths {
  readonly original: string;
}

/** The format's own encoding of an original: JPEG at 90, as 0009 has HEIC's, the lossless ones lossless. */
const originalEncodings: Readonly<Record<ImageFormat, (image: Sharp) => Sharp>> = {
  jpeg: (image) => image.jpeg({ quality: 90 }),
  png: (image) => image.png(),
  webp: (image) => image.webp({ quality: 90 }),
  avif: (image) => image.avif({ quality: 70 }),
  gif: (image) => image.gif(),
  tiff: (image) => image.tiff({ compression: "lzw" }),
};

/** The formats whose frames are kept: the others' further pages, as a TIFF's, are left out. */
const animatedFormats: ReadonlySet<ImageFormat> = new Set(["gif", "webp"]);

/**
 * Images with sharp (libvips), as docs/chat/decisions/0004-image-copies-without-metadata.md has
 * them made: on one libvips thread, with its cache off, so the 2 GB server stays flat. It takes no
 * turn itself: its callers hold the server's one media slot around a whole file.
 *
 * Nothing it writes keeps metadata but the colour profile: sharp drops EXIF, XMP and IPTC unless
 * asked to keep them, which it never is (`withMetadata`, `keepExif`), as a decoded HEIC's PNG
 * still carries its Exif, location included.
 */
export class SharpImages {
  constructor() {
    // Both are process-wide; no other code of the server uses sharp.
    sharp.cache(false);
    sharp.concurrency(1);
  }

  /** The header, read alone, so a picture too large to decode is still measured; `undefined` for no image. */
  metadata(input: Buffer | string): Promise<Metadata | undefined> {
    return sharp(input, { limitInputPixels: false })
      .metadata()
      .catch(() => undefined);
  }

  /**
   * An avatar: turned upright, cropped to its centre square, `size` px square, as WebP. Its colours
   * are converted to sRGB, which a WebP without a profile is read as. Throws when the bytes can't be
   * decoded or hold more than `maxPixels`.
   */
  avatar(input: Buffer, size: number, maxPixels: number): Promise<Buffer> {
    return sharp(input, { limitInputPixels: maxPixels })
      .autoOrient()
      .resize(size, size, { fit: "cover", position: "centre" })
      .webp()
      .toBuffer();
  }

  /**
   * What the file is, from its bytes alone, never the name or media type a client gave; `undefined`
   * for anything else, SVG and PDF included, and for an image over {@link IMAGE_MAX_PIXELS}.
   */
  async sniff(path: string): Promise<SniffedImage | undefined> {
    const metadata = await this.metadata(path);
    if (metadata === undefined || metadata.width * metadata.height > IMAGE_MAX_PIXELS) {
      return undefined;
    }
    if (metadata.format === "heif") {
      if (metadata.compression === "hevc") return { kind: "heic" };
      return metadata.compression === "av1" ? { kind: "image", format: "avif" } : undefined;
    }
    const format = imageFormats.find((each) => each === metadata.format);
    return format === undefined ? undefined : { kind: "image", format };
  }

  /**
   * The image turned upright and re-encoded in its own format, with the two WebP copies; an
   * animated GIF or WebP keeps its frames. Answers the upright size, a frame's for an animation.
   * Throws when it can't be decoded.
   */
  async image(path: string, format: ImageFormat, out: ImagePaths): Promise<ImageSize> {
    const animated = animatedFormats.has(format);
    const options: SharpOptions = { limitInputPixels: IMAGE_MAX_PIXELS, animated };
    const metadata = await sharp(path, options).metadata();
    await originalEncodings[format](sharp(path, options).autoOrient().keepIccProfile()).toFile(
      out.original,
    );
    await this.#copies(() => sharp(path, options).autoOrient(), out);
    // An animation is read as its frames stacked, one page high each.
    const pageHeight = animated ? metadata.pageHeight : undefined;
    return {
      width: metadata.autoOrient.width,
      height: pageHeight ?? metadata.autoOrient.height,
    };
  }

  /**
   * A HEIC's original, as 0009 has it: ffmpeg's PNG, already turned by the HEIF's `irot` and
   * `imir`, as a JPEG at quality 90, with the two copies. The PNG's Exif Orientation is left
   * alone, as the HEIF rules have it.
   */
  async decodedHeic(png: Buffer, out: ImagePaths): Promise<ImageSize> {
    const options: SharpOptions = { limitInputPixels: IMAGE_MAX_PIXELS };
    const info = await sharp(png, options)
      .keepIccProfile()
      .jpeg({ quality: 90 })
      .toFile(out.original);
    await this.#copies(() => sharp(png, options), out);
    return { width: info.width, height: info.height };
  }

  /** A video's poster frame, ffmpeg's PNG at most {@link DISPLAY_SIZE} px, as the two copies. */
  async poster(png: Buffer, out: CopyPaths): Promise<ImageSize> {
    const metadata = await sharp(png, { limitInputPixels: IMAGE_MAX_PIXELS }).metadata();
    await this.#copies(() => sharp(png, { limitInputPixels: IMAGE_MAX_PIXELS }), out);
    return { width: metadata.width, height: metadata.height };
  }

  /** One after the other, each from its own decode, so only one is in memory at a time. */
  async #copies(source: () => Sharp, out: CopyPaths): Promise<void> {
    await webpCopy(source(), THUMBNAIL_SIZE).toFile(out.thumbnail);
    await webpCopy(source(), DISPLAY_SIZE).toFile(out.display);
  }
}

function webpCopy(image: Sharp, size: number): Sharp {
  return image
    .resize(size, size, { fit: "inside", withoutEnlargement: true })
    .keepIccProfile()
    .webp({ quality: 80 });
}
