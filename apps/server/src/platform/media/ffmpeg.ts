import { spawn } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Logger } from "../logger.ts";
import { DISPLAY_SIZE } from "./module-media.ts";

/**
 * How long one ffmpeg or ffprobe run may take before it is killed (docs/chat/decisions/0008): the
 * slowest job took 0.53 s on x64; to be tuned from the real-Pi figures.
 */
export const FFMPEG_RUN_TIMEOUT_MS = 60_000;

/** The most a decoded PNG may take; it is held in memory for sharp, so a larger picture stays plain. */
export const DECODED_PNG_MAX_BYTES = 256 * 1024 * 1024;

/** ffprobe's JSON for a file with a few streams is a few KB. */
const PROBE_MAX_BYTES = 1024 * 1024;

/** Enough of ffmpeg's errors (`-v error`) to tell why a run failed. */
const STDERR_MAX_BYTES = 4096;

/** The tools, in the folder `FFMPEG_DIR` names. */
type Tool = "ffmpeg" | "ffprobe";
const tools: readonly Tool[] = ["ffmpeg", "ffprobe"];

/** Thrown when a run fails, runs too long or writes too much; its message has ffmpeg's errors. */
export class FfmpegFailed extends Error {
  override readonly name = "FfmpegFailed";
}

/** The containers a video is stored in, each kept as it came: stream copy changes none. */
export const videoContainers = {
  mov: { muxer: "mov", mediaType: "video/quicktime", extensions: [".mov", ".qt"] },
  mp4: { muxer: "mp4", mediaType: "video/mp4", extensions: [".mp4", ".m4v"] },
  webm: { muxer: "webm", mediaType: "video/webm", extensions: [".webm"] },
  matroska: { muxer: "matroska", mediaType: "video/x-matroska", extensions: [".mkv"] },
} as const;
export type VideoContainer = keyof typeof videoContainers;

/** One stream of a probed file. */
export interface ProbedStream {
  /** `video`, `audio`, `data` and the like. */
  readonly codecType: string;
  /** `hevc`, `h264`, `aac` and the like; undefined for a codec ffprobe doesn't know. */
  readonly codecName: string | undefined;
}

/** What ffprobe reads of a file. */
export interface ProbedMedia {
  /** The demuxer's names, such as `mov,mp4,m4a,3gp,3g2,mj2` or `matroska,webm`. */
  readonly formatName: string;
  /** A MOV or MP4's `major_brand`, such as `qt  ` or `isom`. */
  readonly majorBrand: string | undefined;
  readonly durationSeconds: number | undefined;
  readonly streams: readonly ProbedStream[];
}

const probeSchema = z.object({
  format: z.object({
    format_name: z.string(),
    duration: z.string().optional(),
    tags: z.record(z.string(), z.string()).optional(),
  }),
  streams: z
    .array(z.object({ codec_type: z.string(), codec_name: z.string().optional() }))
    .default([]),
});

/** HEIF's image brands: the mov demuxer reads a HEIC too, which is no video. */
const heifBrands: ReadonlySet<string> = new Set(["heic", "heix", "mif1", "msf1", "avif", "avis"]);

/** The codecs a WebM may hold; any other in a Matroska file keeps it Matroska. */
const webmCodecs: ReadonlySet<string> = new Set(["vp8", "vp9", "opus", "vorbis"]);

/**
 * The container a probed file is stored in, or `undefined` when it isn't a video this build
 * strips: only MOV, MP4, Matroska and WebM with a video stream are.
 */
export function videoContainerOf(probed: ProbedMedia): VideoContainer | undefined {
  const formats = probed.formatName.split(",");
  if (!probed.streams.some((stream) => stream.codecType === "video")) return undefined;
  if (formats.includes("mov")) {
    if (probed.majorBrand !== undefined && heifBrands.has(probed.majorBrand.trim())) {
      return undefined;
    }
    return probed.majorBrand === "qt  " ? "mov" : "mp4";
  }
  if (formats.includes("matroska")) {
    const kept = probed.streams.filter(
      (stream) => stream.codecType === "video" || stream.codecType === "audio",
    );
    return kept.every((stream) => webmCodecs.has(stream.codecName ?? "")) ? "webm" : "matroska";
  }
  return undefined;
}

/** How a {@link Ffmpeg} is found and run. */
export interface FfmpegOptions {
  /** The folder holding `ffmpeg` and `ffprobe`. */
  readonly folder: string;
  readonly logger: Logger;
  /** {@link FFMPEG_RUN_TIMEOUT_MS} by default; tests shorten it. */
  readonly runTimeoutMs?: number;
}

/**
 * The bundled minimal ffmpeg and ffprobe (docs/chat/decisions/0008, 0009), each run a short-lived
 * child started with an argument list and no shell, on one thread. It takes no turn itself: its
 * callers hold the server's one media slot around a whole file.
 */
export class Ffmpeg {
  readonly #folder: string;
  readonly #available: boolean;
  readonly #runTimeoutMs: number;

  private constructor(folder: string, available: boolean, runTimeoutMs: number) {
    this.#folder = folder;
    this.#available = available;
    this.#runTimeoutMs = runTimeoutMs;
  }

  /**
   * Checks once that both tools are there and may be run. When not, it logs one warning and
   * {@link isAvailable} is false: video and HEIC are then shared as plain files.
   */
  static async find(options: FfmpegOptions): Promise<Ffmpeg> {
    const available = await executable(options.folder);
    if (!available) {
      options.logger.warn(
        { folder: options.folder },
        "ffmpeg and ffprobe can't be run from this folder; videos and HEIC photos are shared as plain files",
      );
    }
    return new Ffmpeg(options.folder, available, options.runTimeoutMs ?? FFMPEG_RUN_TIMEOUT_MS);
  }

  /** Whether the start's check found both tools. */
  isAvailable(): boolean {
    return this.#available;
  }

  async probe(path: string): Promise<ProbedMedia> {
    // ffprobe has no `-nostdin`, which 0008 gives it: it reads no input from stdin anyway.
    const output = await this.#run(
      "ffprobe",
      ["-v", "error", "-show_format", "-show_streams", "-of", "json", path],
      PROBE_MAX_BYTES,
    );
    const parsed = probeSchema.safeParse(JSON.parse(output.toString("utf8")));
    if (!parsed.success) throw new FfmpegFailed("ffprobe's answer can't be read");
    const { format, streams } = parsed.data;
    const duration = Number.parseFloat(format.duration ?? "");
    return {
      formatName: format.format_name,
      majorBrand: format.tags?.["major_brand"],
      durationSeconds: Number.isFinite(duration) ? duration : undefined,
      streams: streams.map((stream) => ({
        codecType: stream.codec_type,
        codecName: stream.codec_name,
      })),
    };
  }

  /**
   * Writes the video and audio streams to `output` by stream copy, in `container`, without any
   * metadata, chapters or the encoder's name; the display matrix, which is the track's, stays.
   */
  async strip(input: string, output: string, container: VideoContainer): Promise<void> {
    const { muxer } = videoContainers[container];
    const faststart = muxer === "mov" || muxer === "mp4" ? ["-movflags", "+faststart"] : [];
    await this.#run(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-i",
        input,
        "-map",
        "0:v",
        "-map",
        "0:a?",
        "-c",
        "copy",
        "-map_metadata",
        "-1",
        "-map_metadata:s:v",
        "-1",
        "-map_metadata:s:a",
        "-1",
        "-map_chapters",
        "-1",
        ...faststart,
        "-fflags",
        "+bitexact",
        "-f",
        muxer,
        output,
      ],
      STDERR_MAX_BYTES,
    );
  }

  /**
   * The poster frame as a PNG: the frame at 1 s, or at half the duration of a clip shorter than
   * 2 s, where 1 s would be past its middle; turned by the display matrix, at most
   * {@link DISPLAY_SIZE} px on its long side and never enlarged.
   */
  poster(path: string, durationSeconds: number | undefined): Promise<Buffer> {
    const at = durationSeconds !== undefined && durationSeconds < 2 ? durationSeconds / 2 : 1;
    // 0008's `scale=1600:1600` would enlarge a smaller video's frame to 1600 px; the frame's own
    // size caps it. The display matrix is applied before the filter, so `iw` and `ih` are upright.
    const size = String(DISPLAY_SIZE);
    const scale = `scale=w='min(${size},iw)':h='min(${size},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
    return this.#png(["-ss", String(at), "-i", path, "-frames:v", "1", "-vf", scale]);
  }

  /** A HEIC's primary image as a PNG, turned by its `irot` and `imir`, with its colour profile. */
  decodeHeic(path: string): Promise<Buffer> {
    return this.#png(["-i", path, "-frames:v", "1"]);
  }

  async #png(input: readonly string[]): Promise<Buffer> {
    const png = await this.#run(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-threads",
        "1",
        ...input,
        "-filter_threads",
        "1",
        "-threads",
        "1",
        "-c:v",
        "png",
        "-compression_level",
        "1",
        "-f",
        "image2",
        "pipe:1",
      ],
      DECODED_PNG_MAX_BYTES,
    );
    if (png.length === 0) throw new FfmpegFailed("ffmpeg made no frame");
    return png;
  }

  /** Runs a tool, killing it past the timeout or once its output passes `maxStdoutBytes`. */
  #run(tool: Tool, args: readonly string[], maxStdoutBytes: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const child = spawn(join(this.#folder, tool), args, {
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const stdout: Buffer[] = [];
      let stdoutBytes = 0;
      const stderr: Buffer[] = [];
      let stderrBytes = 0;
      let failure: Error | undefined;
      const stop = (reason: string): void => {
        failure ??= new FfmpegFailed(`${tool} ${reason}`);
        child.kill("SIGKILL");
      };
      const timer = setTimeout(() => {
        stop(`ran past ${String(this.#runTimeoutMs)} ms`);
      }, this.#runTimeoutMs);
      child.stdout.on("data", (chunk: Buffer) => {
        stdoutBytes += chunk.length;
        if (stdoutBytes > maxStdoutBytes) stop(`wrote more than ${String(maxStdoutBytes)} bytes`);
        else stdout.push(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => {
        if (stderrBytes < STDERR_MAX_BYTES)
          stderr.push(chunk.subarray(0, STDERR_MAX_BYTES - stderrBytes));
        stderrBytes += chunk.length;
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(new FfmpegFailed(`${tool} couldn't be started`, { cause: error }));
      });
      // Once the child is gone and its pipes are closed, a killed one included.
      child.on("close", (code, signal) => {
        clearTimeout(timer);
        if (failure !== undefined) reject(failure);
        else if (code === 0) resolve(Buffer.concat(stdout));
        else {
          const errors = Buffer.concat(stderr).toString("utf8").trim();
          reject(new FfmpegFailed(`${tool} ended with ${String(code ?? signal)}: ${errors}`));
        }
      });
    });
  }
}

/** Whether both tools are in `folder` and may be run by the server's user. */
async function executable(folder: string): Promise<boolean> {
  try {
    await Promise.all(tools.map((tool) => access(join(folder, tool), constants.X_OK)));
    return true;
  } catch {
    return false;
  }
}
