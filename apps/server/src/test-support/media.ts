import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { pino } from "pino";
import type { Logger } from "../platform/logger.ts";

const run = promisify(execFile);

/** `apps/server/test-fixtures/media/`, whose README tells each file's metadata and rotation. */
export const mediaFixtures = fileURLToPath(new URL("../../test-fixtures/media/", import.meta.url));

/**
 * The run environment's ffmpeg and ffprobe, which the media tests run for real; they fail, never
 * skip, where there are none.
 */
export function testFfmpegDir(): string {
  const folder = process.env["FFMPEG_DIR"];
  if (folder === undefined || folder === "") {
    throw new Error(
      "FFMPEG_DIR isn't set: the media tests need the folder of the minimal ffmpeg and ffprobe, as the run environment sets it",
    );
  }
  return folder;
}

/** What ffprobe reads of a file's tags and side data. */
export interface ProbedTags {
  readonly format: { readonly tags?: Readonly<Record<string, string>> };
  readonly streams: readonly {
    readonly codec_type?: string;
    readonly tags?: Readonly<Record<string, string>>;
    readonly side_data_list?: readonly Readonly<Record<string, unknown>>[];
  }[];
}

/** The format's and streams' tags and the streams' side data, such as a display matrix. */
export async function probedTags(path: string): Promise<ProbedTags> {
  const entries = "format=format_name:format_tags:stream=codec_type:stream_tags:stream_side_data";
  const { stdout } = await run(join(testFfmpegDir(), "ffprobe"), [
    "-v",
    "error",
    "-show_entries",
    entries,
    "-of",
    "json",
    path,
  ]);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ffprobe's JSON, which the test reads.
  return JSON.parse(stdout) as ProbedTags;
}

/** The md5 of a file's video or audio packets, which a stream copy leaves as they were. */
export async function streamMd5(path: string, stream: "v" | "a"): Promise<string> {
  const { stdout } = await run(join(testFfmpegDir(), "ffmpeg"), [
    "-nostdin",
    "-v",
    "error",
    "-i",
    path,
    "-map",
    `0:${stream}`,
    "-c",
    "copy",
    "-f",
    "md5",
    "-",
  ]);
  return stdout.trim();
}

/** A logger from `debug` up whose lines the test reads, each parsed. */
export function recordingLogger(): {
  readonly logger: Logger;
  readonly lines: Record<string, unknown>[];
} {
  const lines: Record<string, unknown>[] = [];
  const logger = pino(
    { level: "debug" },
    {
      write: (line: string) => {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- pino writes an object per line.
        lines.push(JSON.parse(line) as Record<string, unknown>);
      },
    },
  );
  return { logger, lines };
}

/** pino's `warn` level. */
export const WARN = 40;
