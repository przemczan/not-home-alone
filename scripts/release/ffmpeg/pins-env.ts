import type { Pins } from "../pins.ts";

/**
 * The environment build-ffmpeg.sh takes its pins from, as `NAME=value` lines a shell can source:
 * the run environment's .devcontainer/ffmpeg/pins.env holds exactly this text.
 */
export function ffmpegPinsEnv(pins: Pins): string {
  return [
    `FFMPEG_VERSION=${pins.ffmpeg.version}`,
    `FFMPEG_SHA256=${pins.ffmpeg.sourceSha256}`,
    `ZLIB_VERSION=${pins.zlib.version}`,
    `ZLIB_SHA256=${pins.zlib.sourceSha256}`,
    "",
  ].join("\n");
}
